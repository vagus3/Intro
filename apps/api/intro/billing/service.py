"""구독·결제 규칙. API 뷰와 갱신 작업(billing_run), 웹훅이 이 함수들만 부른다.

- 금액은 언제나 plans 카탈로그로 서버가 정한다. 승인 전에 저장한 금액과 다시 비교한다.
- 결제 대행사 호출에는 주문마다 고정된 Idempotency-Key를 붙여, 다시 시도해도 한 번만 처리된다.
- 사용자 소유 데이터는 RLS 아래에서 다룬다. 세션이 없는 작업은 owner_scope(대상)로 감싸서 부른다.
- 감사 기록에는 등급·기간·금액·결과만 남긴다(카드 정보·빌링키 없음).
"""

from __future__ import annotations

import logging
import math
import secrets
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from django.core.mail import EmailMessage
from django.utils import timezone

from intro.audit.service import record
from intro.common.ids import uuid7

from . import entitlements, identity, plans
from .gateway import GatewayError, PaymentResult, get_gateway
from .gateway import enabled as gateway_enabled
from .models import (
    BillingClock,
    IdentityKey,
    IdentityVerification,
    LedgerEntry,
    Payment,
    Subscription,
    UsageEvent,
)

logger = logging.getLogger(__name__)
IDEMPOTENCY_NS = uuid.UUID("5f0a3c52-7d39-4a51-9a39-2f0f8f4b6a11")
RETRY_DELAYS = (timedelta(days=1), timedelta(days=2))  # 첫 실패 뒤 1일, 그다음 2일(총 3번 시도)


class BillingError(Exception):
    """화면에 그대로 보여 줄 수 있는 오류. code로 화면이 다음 행동(본인확인 등)을 고른다."""

    def __init__(self, status: int, code: str, message: str, gateway_code: str = "") -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.gateway_code = gateway_code  # 결제 대행사가 준 오류 코드(없으면 빈 값)


# 결제 실패 사유. 같은 카드로 다시 시도해도 소용없는 것(card_unusable)은 재시도를 건너뛰고 카드 교체를 청한다.
CARD_UNUSABLE = frozenset(
    {
        "INVALID_STOPPED_CARD",
        "INVALID_CARD_LOST_OR_STOLEN",
        "INVALID_REJECT_CARD",
        "INVALID_CARD_EXPIRATION",
        "INVALID_CARD_NUMBER",
        "INVALID_BILL_KEY_REQUEST",
        "NOT_REGISTERED_CARD_COMPANY",
        "NOT_SUPPORTED_CARD_TYPE",
        "EXCEED_MAX_AUTH_COUNT",
    }
)
INSUFFICIENT = frozenset(
    {
        "REJECT_CARD_PAYMENT",
        "REJECT_ACCOUNT_PAYMENT",
        "EXCEED_MAX_PAYMENT_AMOUNT",
        "EXCEED_MAX_DAILY_PAYMENT_COUNT",
        "EXCEED_MAX_MONTHLY_PAYMENT_AMOUNT",
        "EXCEED_MAX_AMOUNT",
        "EXCEED_MAX_ONE_DAY_AMOUNT",
    }
)


def failure_reason(code: str) -> str:
    """토스 오류 코드 → card_unusable(정지·분실·만료) · insufficient(잔액·한도) · temporary(그 밖)."""
    if code in CARD_UNUSABLE:
        return "card_unusable"
    if code in INSUFFICIENT:
        return "insufficient"
    return "temporary"


REASON_TEXT = {
    "card_unusable": "등록한 카드를 쓸 수 없어요(정지·분실·유효기간 만료 등). 다른 카드로 바꿔 주세요.",
    "insufficient": "한도를 넘었거나 잔액이 부족해요. 체크카드면 잔액을 채우거나 카드를 바꿔 주세요.",
    "temporary": "결제를 마치지 못했어요. 잠시 뒤 다시 시도해요.",
}


def latest_failure_reason(owner_id) -> str:
    """가장 최근에 실패한 갱신 결제의 사유. 없으면 빈 값."""
    payment = (
        Payment.objects.filter(owner_id=owner_id, kind=Payment.Kind.RENEWAL, status=Payment.Status.FAILED)
        .order_by("-created_at")
        .first()
    )
    return failure_reason(payment.failure_code) if payment else ""


def _idem(*parts: object) -> str:
    return str(uuid.uuid5(IDEMPOTENCY_NS, ":".join(str(p) for p in parts)))


def new_order_id() -> str:
    return "intro-" + uuid7().hex  # 38자, 영문·숫자·하이픈(토스 규칙 6~64자)


# --- 구독 행·전역 색인 ------------------------------------------------------


def subscription_for(user) -> Subscription:
    sub = Subscription.objects.filter(owner_id=user.pk).first()
    if sub is None:
        sub = Subscription(owner_id=user.pk, customer_key=secrets.token_hex(16))
        sub.save()
    elif not sub.customer_key:
        sub.customer_key = secrets.token_hex(16)
        sub.save(update_fields=["customer_key", "updated_at"])
    return sub


def sync_clock(sub: Subscription) -> None:
    BillingClock.objects.update_or_create(
        owner_id=sub.owner_id,
        defaults={
            "period_end": sub.current_period_end
            if sub.status in (Subscription.Status.ACTIVE, Subscription.Status.PAST_DUE)
            else None,
            "auto_renew": sub.auto_renew
            and sub.status in (Subscription.Status.ACTIVE, Subscription.Status.PAST_DUE),
            "trial_ends_at": sub.trial_ends_at,
            "next_retry_at": sub.next_retry_at,
        },
    )


def _ledger(payment: Payment) -> None:
    LedgerEntry.objects.update_or_create(
        order_id=payment.order_id,
        defaults={
            "owner_id": payment.owner_id,
            "payment_key": payment.payment_key,
            "plan": payment.plan,
            "period": payment.period,
            "amount": payment.amount,
            "refunded_amount": payment.refunded_amount,
            "method": payment.method,
            "status": payment.status,
            "approved_at": payment.approved_at,
        },
    )


# --- 본인확인 ------------------------------------------------------------------


def identity_of(user) -> IdentityVerification | None:
    return IdentityVerification.objects.filter(owner_id=user.pk).first()


def is_adult(iv: IdentityVerification, today: date) -> bool:
    # 출생 연도만 남기므로, 확인 때 성인이었거나 올해 생일이 지나지 않았어도 성인인 해(연도 차 - 1)를 본다.
    return iv.adult or (today.year - iv.birth_year - 1) >= plans.minimum_age()


def require_identity(user, *, adult: bool) -> None:
    if not identity.required():
        return
    iv = identity_of(user)
    if iv is None:
        raise BillingError(403, "identity_required", "처음 결제하기 전에 휴대폰 본인확인이 한 번 필요해요.")
    if adult and not is_adult(iv, timezone.localdate()):
        raise BillingError(
            403,
            "minor",
            f"만 {plans.minimum_age()}세 미만은 결제할 수 없어요. 무료 기능은 그대로 쓸 수 있어요.",
        )


def start_identity(user) -> identity.Started:
    try:
        return identity.get_identity().start()
    except identity.IdentityError as exc:
        raise BillingError(
            502, "identity_unavailable", exc.message or "본인확인을 시작하지 못했어요."
        ) from exc


def complete_identity(user, tx_id: str) -> IdentityVerification:
    try:
        verified = identity.get_identity().result(tx_id)
    except identity.IdentityError as exc:
        raise BillingError(400, "identity_failed", exc.message or "본인확인을 마치지 못했어요.") from exc
    today = timezone.localdate()
    adult = identity.age_on(verified.birth_date, today) >= plans.minimum_age()
    digest = identity.ci_hash(verified.ci)
    iv, _ = IdentityVerification.objects.update_or_create(
        owner_id=user.pk,
        defaults={
            "provider": identity.provider_name(),
            "verified_at": timezone.now(),
            "birth_year": verified.birth_date.year,
            "adult": adult,
            "ci_hash": digest,
        },
    )
    key, created = IdentityKey.objects.get_or_create(ci_hash=digest, defaults={"owner_id": user.pk})
    if not created and key.owner_id is None:
        key.owner_id = user.pk
        key.save(update_fields=["owner"])
    record(
        "billing.identity.verify",
        actor=user,
        subject_id=user.pk,
        meta={"adult": adult, "provider": identity.provider_name()},
    )
    # 초대 코드로 가입한 친구면 처음 보는 사람인지 보고 초대한 회원에게 보상한다(미성년자도 한 사람으로 셈).
    from .referrals import settle_for

    settle_for(user, now=timezone.now())
    if not adult:
        raise BillingError(
            403,
            "minor",
            f"만 {plans.minimum_age()}세 미만은 결제할 수 없어요. 무료 기능은 그대로 쓸 수 있어요.",
        )
    return iv


# --- 체험 ---------------------------------------------------------------------


def start_trial(user, now: datetime | None = None) -> Subscription:
    now = now or timezone.now()
    if not gateway_enabled() or not identity.required():
        raise BillingError(503, "trial_unavailable", "체험은 결제와 본인확인을 연결한 뒤 열려요.")
    require_identity(user, adult=False)
    iv = identity_of(user)
    state = entitlements.standing(user.pk, now)
    if state.plan != "free":
        raise BillingError(409, "plan_conflict", "이미 유료 등급이나 체험을 쓰고 있어요.")
    key = IdentityKey.objects.filter(ci_hash=iv.ci_hash).first()
    sub = subscription_for(user)
    if sub.trial_started_at or (key and key.trial_used_at):
        raise BillingError(409, "trial_used", "체험은 한 사람당 한 번만 쓸 수 있어요.")
    trial = plans.trial()
    # 체험 전에 받아 둔 친구 초대 보상을 체험 기간에 더한다.
    days = trial["days"] + sub.bonus_days
    sub.trial_started_at = now
    sub.trial_ends_at = now + timedelta(days=days)
    bonus, sub.bonus_days = sub.bonus_days, 0
    sub.save()
    IdentityKey.objects.filter(ci_hash=iv.ci_hash).update(trial_used_at=now)
    sync_clock(sub)
    record("billing.trial.start", actor=user, subject_id=user.pk, meta={"days": days, "bonus_days": bonus})
    return sub


def trial_used(owner_id, sub: Subscription | None = None) -> bool:
    """이 계정이나 같은 사람(본인확인 CI)이 체험을 이미 썼는지. owner_scope(owner_id) 안에서 부른다."""
    sub = sub if sub is not None else Subscription.objects.filter(owner_id=owner_id).first()
    if sub is not None and sub.trial_started_at:
        return True
    iv = IdentityVerification.objects.filter(owner_id=owner_id).first()
    return bool(iv) and IdentityKey.objects.filter(ci_hash=iv.ci_hash, trial_used_at__isnull=False).exists()


def grant_days(owner_id, days: int, now: datetime | None = None) -> str:
    """친구 초대 보상: 무료로 쓰는 기간을 days일 더한다. owner_scope(owner_id) 안에서 부른다.

    - 유료 이용 중이면 이용 기간을 늘린다(자동 갱신이면 다음 결제도 그만큼 늦어진다). → "paid"
    - 체험 중이면 체험이 끝나는 날을 늘린다. → "trial"
    - 체험을 이미 썼으면 지금부터 Frontier를 다시 연다(체험과 같은 혜택). → "window"
    - 체험 전이면 받아 두었다가 체험을 시작할 때 더한다. 체험 기회를 대신 써 버리지 않는다. → "banked"
    """
    now = now or timezone.now()
    extra = timedelta(days=days)
    state = entitlements.standing(owner_id, now)
    sub = Subscription.objects.filter(owner_id=owner_id).first()
    if sub is None:
        sub = Subscription(owner_id=owner_id, customer_key=secrets.token_hex(16))
    if state.plan != "free" and not state.trial:
        sub.current_period_end = max(sub.current_period_end or now, now) + extra
        if sub.status == Subscription.Status.PAST_DUE:
            # 결제를 다시 시도하던 중이면 받은 기간이 끝날 때 새로 결제한다.
            sub.status = Subscription.Status.ACTIVE
            sub.retry_count = 0
            sub.next_retry_at = None
        applied = "paid"
    elif state.trial:
        sub.trial_ends_at = sub.trial_ends_at + extra
        applied = "trial"
    elif trial_used(owner_id, sub):
        sub.trial_started_at = now
        sub.trial_ends_at = now + extra
        applied = "window"
    else:
        sub.bonus_days += days
        applied = "banked"
    sub.save()
    sync_clock(sub)
    return applied


# --- 주문(한 번 결제) -----------------------------------------------------------


def _check_plan(plan_id: str, period: str) -> plans.Plan:
    if plan_id not in plans.PAID_PLAN_IDS or period not in plans.PERIODS:
        raise BillingError(400, "invalid_plan", "요금제나 기간이 올바르지 않아요.")
    return plans.plan(plan_id)


def _check_conflict(user, plan_id: str, *, now: datetime, allow_same: bool) -> entitlements.Standing:
    state = entitlements.standing(user.pk, now)
    if state.plan == "free" or state.trial:
        return state
    if state.plan == plan_id and allow_same and not state.auto_renew:
        return state
    current = plans.plan(state.plan).name
    if state.auto_renew:
        raise BillingError(
            409, "plan_conflict", f"{current} 자동 갱신 중이에요. 자동 갱신을 끄면 기간 끝에 바꿀 수 있어요."
        )
    raise BillingError(
        409, "plan_conflict", f"지금 {current}을(를) 이용 중이에요. 기간이 끝나거나 환불한 뒤 바꿀 수 있어요."
    )


def create_order(
    user, plan_id: str, period: str, now: datetime | None = None
) -> tuple[Payment, Subscription]:
    now = now or timezone.now()
    plan = _check_plan(plan_id, period)
    require_identity(user, adult=True)
    _check_conflict(user, plan_id, now=now, allow_same=True)
    sub = subscription_for(user)
    payment = Payment(
        owner_id=user.pk,
        order_id=new_order_id(),
        kind=Payment.Kind.ONE_TIME,
        plan=plan_id,
        period=period,
        amount=plan.amount(period),
    )
    payment.save()
    _ledger(payment)
    record(
        "billing.order.create",
        actor=user,
        subject_id=user.pk,
        meta={"plan": plan_id, "period": period, "amount": payment.amount, "kind": payment.kind},
    )
    return payment, sub


def _apply_result(payment: Payment, result: PaymentResult) -> None:
    payment.payment_key = result.payment_key
    payment.method = result.method[:20]
    payment.easy_pay_provider = result.easy_pay_provider[:40]
    payment.approved_at = result.approved_at or timezone.now()
    payment.receipt_url = result.receipt_url[:500]
    payment.status = Payment.Status.DONE


def _activate(sub: Subscription, payment: Payment, *, now: datetime, auto_renew: bool) -> None:
    """결제 완료 → 이용 기간을 연다. 같은 등급이 이용 중이면 기간 끝에 이어 붙인다."""
    extending = (
        sub.plan == payment.plan
        and sub.status == Subscription.Status.ACTIVE
        and sub.current_period_end is not None
        and sub.current_period_end > now
    )
    start = sub.current_period_end if extending else now
    end = start + timedelta(days=plans.period_days(payment.period))
    sub.plan = payment.plan
    sub.period = payment.period
    sub.status = Subscription.Status.ACTIVE
    sub.current_period_start = sub.current_period_start if extending else now
    sub.current_period_end = end
    sub.auto_renew = auto_renew
    sub.retry_count = 0
    sub.next_retry_at = None
    if sub.trial_ends_at and sub.trial_ends_at > now:
        sub.trial_ends_at = now  # 유료로 바꾸면 체험은 끝난다
    sub.save()
    payment.period_start = start
    payment.period_end = end
    payment.save()
    _ledger(payment)
    sync_clock(sub)


def confirm_order(
    user, *, payment_key: str, order_id: str, amount: int, now: datetime | None = None
) -> Payment:
    now = now or timezone.now()
    payment = Payment.objects.filter(owner_id=user.pk, order_id=order_id).first()
    if payment is None:
        raise BillingError(404, "order_not_found", "주문을 찾지 못했어요.")
    if payment.status == Payment.Status.DONE and payment.payment_key == payment_key:
        return payment  # 새로고침 등으로 다시 불려도 같은 결과
    if payment.status != Payment.Status.PENDING:
        raise BillingError(409, "order_closed", "이미 처리된 주문이에요.")
    if int(amount) != payment.amount:
        payment.status = Payment.Status.FAILED
        payment.failure_code = "amount_mismatch"
        payment.save()
        _ledger(payment)
        raise BillingError(400, "amount_mismatch", "결제 금액이 주문과 달라 승인하지 않았어요.")
    try:
        result = get_gateway().confirm(
            payment_key=payment_key,
            order_id=order_id,
            amount=payment.amount,
            idempotency_key=_idem("confirm", order_id),
        )
    except GatewayError as exc:
        payment.status = Payment.Status.FAILED
        payment.failure_code = exc.code[:80]
        payment.payment_key = payment_key[:200]
        payment.save()
        _ledger(payment)
        record(
            "billing.payment.fail",
            actor=user,
            subject_id=user.pk,
            meta={"code": exc.code, "kind": payment.kind},
        )
        raise BillingError(402, "payment_failed", exc.message or "결제를 마치지 못했어요.") from exc
    if result.status != "DONE" or result.total_amount != payment.amount or result.order_id != order_id:
        payment.status = Payment.Status.FAILED
        payment.failure_code = f"status_{result.status}"[:80]
        payment.save()
        _ledger(payment)
        raise BillingError(402, "payment_failed", "결제가 완료되지 않았어요.")
    _apply_result(payment, result)
    sub = subscription_for(user)
    _activate(sub, payment, now=now, auto_renew=sub.auto_renew and sub.plan == payment.plan)
    record(
        "billing.payment.done",
        actor=user,
        subject_id=user.pk,
        meta={
            "plan": payment.plan,
            "period": payment.period,
            "amount": payment.amount,
            "kind": payment.kind,
            "method": payment.method,
        },
    )
    return payment


# --- 자동 갱신(카드 빌링) -------------------------------------------------------


def start_auto(user, plan_id: str, period: str, now: datetime | None = None) -> Subscription:
    now = now or timezone.now()
    _check_plan(plan_id, period)
    require_identity(user, adult=True)
    _check_conflict(user, plan_id, now=now, allow_same=True)
    return subscription_for(user)


def _charge(sub: Subscription, user, *, plan_id: str, period: str, kind: str, now: datetime) -> Payment:
    plan = plans.plan(plan_id)
    secret = sub.secret or {}
    payment = Payment(
        owner_id=sub.owner_id,
        order_id=new_order_id(),
        kind=kind,
        plan=plan_id,
        period=period,
        amount=plan.amount(period),
    )
    payment.save()
    _ledger(payment)
    try:
        result = get_gateway().charge_billing(
            billing_key=secret.get("billing_key", ""),
            customer_key=sub.customer_key,
            amount=payment.amount,
            order_id=payment.order_id,
            order_name=plans.order_name(plan_id, period),
            customer_email="",
            idempotency_key=_idem("charge", payment.order_id),
        )
    except GatewayError as exc:
        payment.status = Payment.Status.FAILED
        payment.failure_code = exc.code[:80]
        payment.save()
        _ledger(payment)
        record(
            "billing.payment.fail",
            actor=user,
            actor_type=None if user else "system",
            subject_id=sub.owner_id,
            meta={"code": exc.code, "kind": kind},
        )
        raise BillingError(
            402, "payment_failed", exc.message or "자동 결제를 마치지 못했어요.", gateway_code=exc.code
        ) from exc
    if result.status != "DONE" or result.total_amount != payment.amount:
        payment.status = Payment.Status.FAILED
        payment.failure_code = f"status_{result.status}"[:80]
        payment.save()
        _ledger(payment)
        raise BillingError(402, "payment_failed", "자동 결제가 완료되지 않았어요.")
    _apply_result(payment, result)
    _activate(sub, payment, now=now, auto_renew=True)
    record(
        "billing.payment.done",
        actor=user,
        subject_id=sub.owner_id,
        meta={
            "plan": plan_id,
            "period": period,
            "amount": payment.amount,
            "kind": kind,
            "method": payment.method,
        },
    )
    return payment


def complete_auto(
    user, *, auth_key: str, customer_key: str, plan_id: str, period: str, now: datetime | None = None
) -> tuple[Subscription, Payment | None]:
    now = now or timezone.now()
    _check_plan(plan_id, period)
    require_identity(user, adult=True)
    state = _check_conflict(user, plan_id, now=now, allow_same=True)
    sub = subscription_for(user)
    if customer_key != sub.customer_key:
        raise BillingError(400, "customer_mismatch", "결제 정보가 이 계정과 맞지 않아요. 다시 시도하세요.")
    try:
        key = get_gateway().issue_billing_key(auth_key=auth_key, customer_key=sub.customer_key)
    except GatewayError as exc:
        raise BillingError(402, "card_register_failed", exc.message or "카드를 등록하지 못했어요.") from exc
    previous = sub.secret if sub.secret_ct is not None else None
    sub.secret = _card_secret(key)
    sub.save()
    if state.plan == plan_id and not state.trial:
        # 같은 등급을 한 번 결제로 쓰는 중이면, 지금은 카드만 등록하고 기간 끝부터 자동 결제한다.
        sub.auto_renew = True
        sub.period = period
        sub.save()
        sync_clock(sub)
        record(
            "billing.auto.register", actor=user, subject_id=user.pk, meta={"plan": plan_id, "period": period}
        )
        return sub, None
    try:
        payment = _charge(sub, user, plan_id=plan_id, period=period, kind=Payment.Kind.BILLING_FIRST, now=now)
    except BillingError:
        # 첫 결제가 실패하면 방금 등록한 카드를 남기지 않는다(이전에 쓰던 카드가 있으면 되돌린다).
        sub.secret = previous
        sub.save()
        record("billing.card.discard", actor=user, subject_id=user.pk, meta={"reason": "first_charge_failed"})
        raise
    return sub, payment


def _card_secret(key) -> dict:
    return {"billing_key": key.billing_key, "card_company": key.card_company, "card_number": key.card_number}


def start_card_change(user, now: datetime | None = None) -> Subscription:
    """카드 교체 등록창을 열 customerKey를 준다. 결제는 하지 않는다."""
    now = now or timezone.now()
    require_identity(user, adult=True)
    sub = subscription_for(user)
    running = sub.status == Subscription.Status.ACTIVE and (
        sub.current_period_end is None or sub.current_period_end > now
    )
    if not (running or sub.status == Subscription.Status.PAST_DUE):
        raise BillingError(
            409, "no_subscription", "이용 중인 유료 등급이 없어요. 결제 화면에서 카드를 등록하세요."
        )
    return sub


def replace_card(user, *, auth_key: str, customer_key: str, now: datetime | None = None) -> Subscription:
    """등록창 결과(authKey)로 새 빌링키를 발급해 카드만 바꾼다. 돈은 받지 않는다."""
    now = now or timezone.now()
    sub = start_card_change(user, now)
    if customer_key != sub.customer_key:
        raise BillingError(400, "customer_mismatch", "결제 정보가 이 계정과 맞지 않아요. 다시 시도하세요.")
    try:
        key = get_gateway().issue_billing_key(auth_key=auth_key, customer_key=sub.customer_key)
    except GatewayError as exc:
        raise BillingError(402, "card_register_failed", exc.message or "카드를 등록하지 못했어요.") from exc
    sub.secret = _card_secret(key)
    if sub.status == Subscription.Status.PAST_DUE:
        sub.next_retry_at = now  # 결제를 재시도 중이었다면 새 카드로 바로 다시 시도한다
    sub.save()
    sync_clock(sub)
    record("billing.card.replace", actor=user, subject_id=user.pk, meta={"company": key.card_company})
    return sub


def remove_card(user, *, reason: str = "user") -> Subscription:
    """저장한 빌링키를 버리고 자동 갱신을 끈다. 이용 기간은 끝까지 유지된다.

    토스페이먼츠에는 빌링키를 폐기하는 공개 API가 없다. 서버에서 키를 지워 다시는 결제에 쓰지 못하게 한다.
    """
    sub = subscription_for(user)
    had_card = sub.secret_ct is not None and bool((sub.secret or {}).get("billing_key"))
    if not had_card and not sub.auto_renew:
        return sub
    sub.secret = None
    sub.auto_renew = False
    sub.next_retry_at = None
    if sub.status == Subscription.Status.PAST_DUE:
        sub.status = (
            Subscription.Status.ACTIVE
            if (sub.current_period_end and sub.current_period_end > timezone.now())
            else Subscription.Status.EXPIRED
        )
        sub.retry_count = 0
    sub.save()
    sync_clock(sub)
    record("billing.card.remove", actor=user, subject_id=user.pk, meta={"reason": reason})
    return sub


def set_auto_renew(user, enabled: bool) -> Subscription:
    sub = subscription_for(user)
    if enabled:
        if not (sub.secret or {}).get("billing_key"):
            raise BillingError(
                409,
                "no_card",
                "자동 갱신은 카드를 등록해야 켤 수 있어요. 결제 화면에서 '자동 갱신'을 고르세요.",
            )
        if sub.status not in (Subscription.Status.ACTIVE, Subscription.Status.PAST_DUE):
            raise BillingError(409, "no_subscription", "이용 중인 유료 등급이 없어요.")
    sub.auto_renew = enabled
    sub.save()
    sync_clock(sub)
    record("billing.auto.toggle", actor=user, subject_id=user.pk, meta={"enabled": enabled})
    return sub


def renew(sub: Subscription, now: datetime | None = None) -> Payment | None:
    """기간이 끝난 자동 갱신 구독을 결제한다. owner_scope(sub.owner_id) 안에서 부른다."""
    now = now or timezone.now()
    if not sub.auto_renew or not (sub.secret or {}).get("billing_key"):
        expire(sub, now)
        return None
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.filter(pk=sub.owner_id).first()
    try:
        return _charge(sub, user, plan_id=sub.plan, period=sub.period, kind=Payment.Kind.RENEWAL, now=now)
    except BillingError as failure:
        reason = failure_reason(failure.gateway_code)
        sub.retry_count += 1
        if reason == "card_unusable":
            # 같은 카드로 다시 시도해도 소용없다. 유예가 끝나는 날까지 두고, 카드를 바꾸면 바로 결제한다.
            sub.retry_count = max(sub.retry_count, len(RETRY_DELAYS))
        if sub.retry_count >= len(RETRY_DELAYS) + 1:
            sub.status = Subscription.Status.EXPIRED
            sub.auto_renew = False
            sub.next_retry_at = None
            sub.save()
            sync_clock(sub)
            _notify(
                user,
                "[intro] 자동 결제가 실패해 Free로 바뀌었어요",
                f"{REASON_TEXT[reason]}\n유료 등급을 끝냈어요. 다시 쓰려면 요금제 화면에서 결제해 주세요.",
            )
            return None
        sub.status = Subscription.Status.PAST_DUE
        if reason == "card_unusable":
            deadline = (sub.current_period_end or now) + sum(RETRY_DELAYS, timedelta())
            sub.next_retry_at = deadline if deadline > now else now + timedelta(days=1)
        else:
            sub.next_retry_at = now + RETRY_DELAYS[sub.retry_count - 1]
        sub.save()
        sync_clock(sub)
        when = f"{timezone.localtime(sub.next_retry_at):%m월 %d일}"
        if reason == "card_unusable":
            body = (
                f"{REASON_TEXT[reason]}\n"
                f"{when}까지 카드를 바꾸지 않으면 유료 등급이 끝나요. 그때까지는 지금 등급을 그대로 써요.\n"
                f"카드 바꾸기: {_settings_url()}"
            )
        else:
            body = (
                f"{REASON_TEXT[reason]}\n{when}에 다시 시도해요. 그 전에 카드를 바꾸면 바로 결제해요.\n"
                f"카드 바꾸기: {_settings_url()}"
            )
        _notify(user, "[intro] 자동 결제에 실패했어요", body)
        return None


def _settings_url() -> str:
    from django.conf import settings

    return f"{(settings.FRONTEND_URL or '').rstrip('/')}/settings/billing"


def expire(sub: Subscription, now: datetime | None = None) -> None:
    now = now or timezone.now()
    if sub.status in (Subscription.Status.ACTIVE, Subscription.Status.PAST_DUE) and (
        sub.current_period_end is None or sub.current_period_end <= now
    ):
        sub.status = Subscription.Status.EXPIRED
        sub.auto_renew = False
        sub.next_retry_at = None
        sub.save()
        record("billing.expire", actor_type="system", subject_id=sub.owner_id, meta={"plan": sub.plan})
    sync_clock(sub)


# --- 환불 ---------------------------------------------------------------------


@dataclass
class RefundQuote:
    amount: int
    reason: str  # unused_within_7_days · prorated · monthly_used · no_payment
    message: str
    payment: Payment | None


def refund_quote(user, now: datetime | None = None) -> RefundQuote:
    now = now or timezone.now()
    payment = (
        Payment.objects.filter(
            owner_id=user.pk,
            status__in=[Payment.Status.DONE],
            period_end__gt=now,
        )
        .order_by("-approved_at")
        .first()
    )
    if payment is None or payment.approved_at is None:
        return RefundQuote(0, "no_payment", "환불할 결제가 없어요.", None)
    balance = payment.amount - payment.refunded_amount
    elapsed = now - payment.approved_at
    if elapsed <= timedelta(days=plans.refund_days()) and not entitlements.used_paid_features_since(
        user.pk, payment.approved_at
    ):
        return RefundQuote(
            balance,
            "unused_within_7_days",
            f"결제 후 {plans.refund_days()}일 안이고 유료 기능을 쓰지 않아 전액 돌려드려요.",
            payment,
        )
    if payment.period == "quarter":
        started = min(plans.period_months("quarter"), math.floor(elapsed.days / 30) + 1)
        monthly = plans.plan(payment.plan).amount("month")
        amount = max(0, min(balance, payment.amount - started * monthly))
        if amount > 0:
            return RefundQuote(
                amount,
                "prorated",
                f"시작된 {started}개월을 월 정가로 빼고 {amount:,}원을 돌려드려요.",
                payment,
            )
        return RefundQuote(0, "prorated", "남은 기간에 돌려드릴 금액이 없어요.", payment)
    return RefundQuote(
        0,
        "monthly_used",
        "월 결제는 결제 후 7일 안에 유료 기능을 쓰지 않았을 때만 환불돼요. "
        "자동 갱신을 끄면 다음 달부터 결제되지 않아요.",
        payment,
    )


def refund(user, now: datetime | None = None) -> RefundQuote:
    now = now or timezone.now()
    quote = refund_quote(user, now)
    if quote.amount <= 0 or quote.payment is None:
        raise BillingError(409, "not_refundable", quote.message)
    payment = quote.payment
    try:
        result = get_gateway().cancel(
            payment_key=payment.payment_key,
            reason="구독 환불",
            amount=quote.amount,
            idempotency_key=_idem("cancel", payment.order_id, quote.amount),
        )
    except GatewayError as exc:
        raise BillingError(
            502, "refund_failed", exc.message or "환불하지 못했어요. 잠시 뒤 다시 시도하세요."
        ) from exc
    payment.refunded_amount = result.total_amount - result.balance_amount
    payment.status = (
        Payment.Status.CANCELED if result.balance_amount == 0 else Payment.Status.PARTIAL_CANCELED
    )
    payment.save()
    _ledger(payment)
    sub = subscription_for(user)
    sub.status = Subscription.Status.CANCELED
    sub.auto_renew = False
    sub.current_period_end = now
    sub.next_retry_at = None
    sub.save()
    sync_clock(sub)
    record(
        "billing.refund",
        actor=user,
        subject_id=user.pk,
        meta={"amount": quote.amount, "reason": quote.reason, "plan": payment.plan},
    )
    return quote


# --- 웹훅 ---------------------------------------------------------------------


def reconcile(result: PaymentResult, owner_id, now: datetime | None = None) -> Payment | None:
    """대행사에서 다시 조회한 결제 상태로 맞춘다. owner_scope(owner_id) 안에서 부른다."""
    now = now or timezone.now()
    payment = Payment.objects.filter(owner_id=owner_id, order_id=result.order_id).first()
    if payment is None:
        return None
    if result.status in ("CANCELED", "PARTIAL_CANCELED") and payment.status in (
        Payment.Status.DONE,
        Payment.Status.PARTIAL_CANCELED,
    ):
        payment.refunded_amount = result.total_amount - result.balance_amount
        payment.status = (
            Payment.Status.CANCELED if result.status == "CANCELED" else Payment.Status.PARTIAL_CANCELED
        )
        payment.save()
        _ledger(payment)
        sub = Subscription.objects.filter(owner_id=owner_id).first()
        if result.status == "CANCELED" and sub and payment.period_end and payment.period_end > now:
            sub.status = Subscription.Status.CANCELED
            sub.auto_renew = False
            sub.current_period_end = now
            sub.save()
            sync_clock(sub)
        record(
            "billing.webhook.cancel",
            actor_type="system",
            subject_id=owner_id,
            meta={"status": result.status, "refunded": payment.refunded_amount},
        )
    elif result.status in ("ABORTED", "EXPIRED") and payment.status == Payment.Status.PENDING:
        payment.status = Payment.Status.FAILED
        payment.failure_code = f"status_{result.status}"
        payment.save()
        _ledger(payment)
    return payment


# --- 내보내기 -------------------------------------------------------------------

EXPORT_USAGE_LIMIT = 5000


def export_data(user) -> dict:
    """내 데이터 내보내기용. 빌링키는 넣지 않고 카드사·가린 번호만 넣는다."""
    from .referrals import export_data as referral_export

    sub = Subscription.objects.filter(owner_id=user.pk).first()
    iv = identity_of(user)
    secret = sub.secret if sub is not None and sub.secret_ct is not None else None
    return {
        "subscription": None
        if sub is None
        else {
            "plan": sub.plan,
            "period": sub.period,
            "status": sub.status,
            "auto_renew": sub.auto_renew,
            "current_period_start": _iso(sub.current_period_start),
            "current_period_end": _iso(sub.current_period_end),
            "trial_started_at": _iso(sub.trial_started_at),
            "trial_ends_at": _iso(sub.trial_ends_at),
            "bonus_days": sub.bonus_days,
            "card": {"company": secret.get("card_company", ""), "number": secret.get("card_number", "")}
            if secret and secret.get("billing_key")
            else None,
        },
        "referral": referral_export(user),
        "payments": [
            {
                "order_id": p.order_id,
                "kind": p.kind,
                "plan": p.plan,
                "period": p.period,
                "amount": p.amount,
                "refunded_amount": p.refunded_amount,
                "status": p.status,
                "method": p.method,
                "easy_pay_provider": p.easy_pay_provider,
                "approved_at": _iso(p.approved_at),
                "receipt_url": p.receipt_url,
            }
            for p in Payment.objects.filter(owner_id=user.pk).order_by("-created_at")
        ],
        "identity": None
        if iv is None
        else {"provider": iv.provider, "verified_at": _iso(iv.verified_at), "birth_year": iv.birth_year},
        "ai_usage": [
            {"at": _iso(e.created_at), "task": e.task, "tier": e.tier, "plan": e.plan, "status": e.status}
            for e in UsageEvent.objects.filter(owner_id=user.pk).order_by("-created_at")[:EXPORT_USAGE_LIMIT]
        ],
    }


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


# --- 알림 ---------------------------------------------------------------------


def _notify(user, subject: str, body: str) -> None:
    email = getattr(user, "email", "") if user else ""
    if not email:
        return
    try:
        EmailMessage(subject=subject, body=body + "\n\n구독·사용량: 설정 › 구독·사용량", to=[email]).send()
    except Exception as exc:
        logger.warning("결제 알림 메일 실패: %s", type(exc).__name__)


def notify_renewal(user, sub: Subscription) -> None:
    plan = plans.plan(sub.plan)
    amount = plan.amount(sub.period)
    when = timezone.localtime(sub.current_period_end)
    _notify(
        user,
        f"[intro] {when:%m월 %d일}에 {plan.name} 자동 결제({amount:,}원)가 있어요",
        f"{when:%Y년 %m월 %d일}에 등록한 카드로 {amount:,}원이 결제돼요. "
        "원하지 않으면 그 전에 설정 › 구독·사용량에서 자동 갱신을 끄세요.",
    )


def notify_referral_reward(user, sub: Subscription | None, *, days: int, applied: str) -> None:
    """초대한 친구가 가입을 마쳐 보상을 받았다고 알린다. 친구가 누구인지는 쓰지 않는다."""
    if applied == "paid" and sub is not None and sub.current_period_end:
        when = timezone.localtime(sub.current_period_end)
        body = f"지금 쓰는 {plans.plan(sub.plan).name} 이용 기간이 {when:%Y년 %m월 %d일}까지 늘었어요."
        if sub.auto_renew:
            body += " 다음 자동 결제도 그날로 미뤄졌어요."
    elif applied in ("trial", "window") and sub is not None and sub.trial_ends_at:
        when = timezone.localtime(sub.trial_ends_at)
        body = f"{when:%Y년 %m월 %d일 %H:%M}까지 Frontier를 써요. 끝나도 자동으로 결제되지 않아요."
    else:
        body = f"체험을 시작하면 {days}일이 더해져요. 설정 › 구독·사용량에서 체험을 시작할 수 있어요."
    # 유료 회원은 Frontier가 아니라 지금 요금제의 기간이 늘어난다.
    gained = {"paid": f"이용 기간이 {days}일 늘었어요", "trial": f"체험이 {days}일 늘었어요"}
    subject = "[intro] 친구 초대로 " + gained.get(applied, f"Frontier {days}일을 받았어요")
    _notify(user, subject, "초대한 친구가 가입을 마쳤어요. " + body)


def notify_trial_end(user, sub: Subscription) -> None:
    when = timezone.localtime(sub.trial_ends_at)
    _notify(
        user,
        "[intro] 체험이 곧 끝나요",
        f"{when:%m월 %d일 %H:%M}에 체험이 끝나고 Free로 돌아가요. 자동 결제는 없어요.",
    )
