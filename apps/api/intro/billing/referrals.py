"""친구 초대: 초대 코드, 코드 입력, 보상.

- 휴대폰 본인확인을 마친 회원은 초대 코드를 받는다(회원마다 하나, 8자, 헷갈리는 0·O·1·I는 쓰지 않음).
- 친구는 가입하고 redeem_days(7일) 안에 코드를 한 번 입력할 수 있다. 가입 화면의 초대 링크가 대신 입력해 준다.
- 친구가 본인확인을 마치면 판정한다. 이 계정을 만든 뒤 처음 확인한 사람이고, 초대받은 친구로 센 적이 없고,
  초대한 회원과 다른 사람이면 초대한 회원에게 days(7일)를 더한다(service.grant_days).
  가짜 계정으로 보상을 쌓지 못하게 하는 장치로, 체험이 "한 사람당 한 번"인 것과 같은 기준이다.
- 결제와 본인확인이 모두 켜져 있을 때만 연다(체험과 같은 조건).
- ReferralCode·Referral은 두 계정에 걸치므로 전역 모델이다. 초대한 회원의 구독을 바꿀 때는
  그 회원의 RLS 범위로 잠시 바꿨다가, 끝나면 요청한 회원(친구)의 범위로 되돌린다.
"""

from __future__ import annotations

import re
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone

from intro.audit.service import record
from intro.common.ratelimit import hit
from intro.security.rls import owner_scope, set_current_owner

from . import identity, plans
from .gateway import enabled as gateway_enabled
from .models import IdentityKey, IdentityVerification, Referral, ReferralCode, Subscription
from .service import BillingError, grant_days, identity_of, notify_referral_reward

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 0·O·1·I를 뺀 32자
CODE_LENGTH = 8
CODE_PATTERN = re.compile(f"[{ALPHABET}]{{{CODE_LENGTH}}}")
REDEEM_LIMIT_PER_HOUR = 10  # 남의 코드를 맞혀 보는 시도를 막는다


def available() -> bool:
    """처음 보는 사람인지 본인확인으로 가리므로, 체험처럼 결제와 본인확인이 모두 켜져 있어야 연다."""
    return gateway_enabled() and identity.required()


def normalize(code: str) -> str:
    """띄어쓰기·하이픈을 빼고 대문자로(예: 'abcd-efgh' → 'ABCDEFGH')."""
    return re.sub(r"[\s-]+", "", code or "").upper()


def _new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def code_for(user) -> ReferralCode | None:
    """내 초대 코드. 없으면 만든다. 본인확인 전이면 None(보상을 받을 사람인지 가릴 수 없음)."""
    existing = ReferralCode.objects.filter(owner_id=user.pk).first()
    if existing is not None:
        return existing
    if identity_of(user) is None:
        return None
    for _ in range(5):
        try:
            with transaction.atomic():
                return ReferralCode.objects.create(owner_id=user.pk, code=_new_code())
        except IntegrityError:
            existing = ReferralCode.objects.filter(owner_id=user.pk).first()
            if existing is not None:  # 같은 회원의 다른 요청이 먼저 만들었다
                return existing
    raise BillingError(503, "referral_unavailable", "초대 코드를 만들지 못했어요. 잠시 뒤 다시 시도하세요.")


def redeem_deadline(user) -> datetime:
    return user.date_joined + timedelta(days=plans.referral()["redeem_days"])


def redeem(user, raw_code: str, now: datetime | None = None) -> Referral:
    """친구가 초대 코드를 입력한다. 본인확인을 이미 마쳤으면 그 자리에서 판정한다."""
    now = now or timezone.now()
    if not available():
        raise BillingError(503, "referral_unavailable", "친구 초대는 결제와 본인확인을 연결한 뒤 열려요.")
    if not hit(f"referral-redeem:{user.pk}", limit=REDEEM_LIMIT_PER_HOUR, window_seconds=3600):
        raise BillingError(
            429, "referral_rate_limited", "초대 코드를 너무 여러 번 입력했어요. 잠시 뒤 다시 시도하세요."
        )
    if Referral.objects.filter(invitee_id=user.pk).exists():
        raise BillingError(409, "referral_used", "초대 코드는 한 번만 입력할 수 있어요.")
    if now > redeem_deadline(user):
        days = plans.referral()["redeem_days"]
        raise BillingError(409, "referral_expired", f"초대 코드는 가입하고 {days}일 안에만 입력할 수 있어요.")
    code = normalize(raw_code)
    owner = ReferralCode.objects.filter(code=code).first() if CODE_PATTERN.fullmatch(code) else None
    if owner is None:
        raise BillingError(404, "referral_invalid", "없는 초대 코드예요. 다시 확인하세요.")
    if owner.owner_id == user.pk:
        raise BillingError(409, "referral_self", "내 초대 코드는 입력할 수 없어요.")
    try:
        with transaction.atomic():
            referral = Referral.objects.create(invitee_id=user.pk, inviter_id=owner.owner_id, code=code)
    except IntegrityError as exc:  # 같은 계정의 요청이 동시에 들어왔다
        raise BillingError(409, "referral_used", "초대 코드는 한 번만 입력할 수 있어요.") from exc
    record("billing.referral.redeem", actor=user, subject_id=user.pk)
    settle(referral, user, now)
    return referral


def settle_for(user, now: datetime | None = None) -> None:
    """친구가 본인확인을 마쳤을 때(service.complete_identity) 부른다. 기다리던 초대가 있으면 판정한다."""
    referral = Referral.objects.filter(invitee_id=user.pk, status=Referral.Status.PENDING).first()
    if referral is not None:
        settle(referral, user, now or timezone.now())


@contextmanager
def _acting_as(owner_id, *, back_to) -> Iterator[None]:
    """요청 안에서 잠시 다른 회원(owner_id)의 RLS 범위로 바꿨다가 요청한 회원(back_to)으로 되돌린다.

    owner_scope는 트랜잭션 설정(SET LOCAL)을 바꾸므로, 되돌리지 않으면 요청의 나머지 쿼리도 그 회원으로 돈다.
    """
    try:
        with owner_scope(owner_id):
            yield
    finally:
        set_current_owner(back_to)


def _new_person(referral: Referral, invitee, iv: IdentityVerification) -> str:
    """보상하지 않을 이유. 처음 보는 사람이면 빈 값."""
    if referral.inviter_id is None:
        return "inviter_gone"
    key = IdentityKey.objects.filter(ci_hash=iv.ci_hash).first()
    # 이 계정을 만들기 전에 본인확인한 사람(다른 계정·탈퇴한 계정)이면 새로 온 사람이 아니다.
    if key is None or key.owner_id != invitee.pk or key.created_at < invitee.date_joined:
        return "person_seen"
    if key.referred_at is not None:
        return "person_counted"
    return ""


def settle(referral: Referral, invitee, now: datetime) -> None:
    """친구가 본인확인을 마쳤으면 보상할지 정한다. 친구의 요청(RLS: 친구) 안에서 부른다."""
    if referral.status != Referral.Status.PENDING:
        return
    iv = identity_of(invitee)
    if iv is None:
        return  # 본인확인을 기다린다
    reason = _new_person(referral, invitee, iv)
    if not reason:
        with _acting_as(referral.inviter_id, back_to=invitee.pk):
            inviter_iv = IdentityVerification.objects.filter(owner_id=referral.inviter_id).first()
        if inviter_iv is not None and inviter_iv.ci_hash == iv.ci_hash:
            reason = "same_person"
    # 이 사람을 초대받은 친구로 센다. 같은 사람이 동시에 두 계정으로 들어와도 한 번만 성공한다.
    if not reason and not IdentityKey.objects.filter(ci_hash=iv.ci_hash, referred_at__isnull=True).update(
        referred_at=now
    ):
        reason = "person_counted"
    if reason:
        referral.status = Referral.Status.REJECTED
        referral.reason = reason
        referral.save(update_fields=["status", "reason"])
        record("billing.referral.reject", actor=invitee, subject_id=invitee.pk, meta={"reason": reason})
        return
    days = plans.referral()["days"]
    inviter_id = referral.inviter_id
    with _acting_as(inviter_id, back_to=invitee.pk):
        applied = grant_days(inviter_id, days, now)
        sub = Subscription.objects.filter(owner_id=inviter_id).first()
    referral.status = Referral.Status.REWARDED
    referral.reward_days = days
    referral.rewarded_at = now
    referral.save(update_fields=["status", "reward_days", "rewarded_at"])
    record(
        "billing.referral.reward",
        actor_type="system",
        subject_id=inviter_id,
        meta={"days": days, "applied": applied},
    )
    inviter = get_user_model().objects.filter(pk=inviter_id).first()
    # 요청이 끝까지 저장된 뒤에만 메일을 보낸다.
    transaction.on_commit(lambda: notify_referral_reward(inviter, sub, days=days, applied=applied))


def _invited(user):
    """내가 초대한 기록. 본인확인 전에 탈퇴한 친구(앞으로도 판정할 수 없음)는 뺀다."""
    return Referral.objects.filter(inviter_id=user.pk).exclude(
        status=Referral.Status.PENDING, invitee__isnull=True
    )


def status_for(user, now: datetime | None = None) -> dict:
    """화면용: 내 초대 코드와 현황, 내가 입력한 초대 코드."""
    now = now or timezone.now()
    terms = plans.referral()
    is_open = available()
    code = code_for(user) if is_open else None
    totals = _invited(user).aggregate(
        invited=Count("id"),
        rewarded=Count("id", filter=Q(status=Referral.Status.REWARDED)),
        pending=Count("id", filter=Q(status=Referral.Status.PENDING)),
        earned=Sum("reward_days"),
    )
    redeemed = Referral.objects.filter(invitee_id=user.pk).first()
    deadline = redeem_deadline(user)
    can_redeem = is_open and redeemed is None and now <= deadline
    sub = Subscription.objects.filter(owner_id=user.pk).first()
    return {
        "available": is_open,
        "code": code.code if code else None,
        "reward_days": terms["days"],
        "redeem_days": terms["redeem_days"],
        "invited": totals["invited"],
        "rewarded": totals["rewarded"],
        "pending": totals["pending"],
        "earned_days": totals["earned"] or 0,
        "bonus_days": sub.bonus_days if sub else 0,
        "redeemed": None
        if redeemed is None
        else {"code": redeemed.code, "status": redeemed.status, "redeemed_at": redeemed.created_at},
        "can_redeem": can_redeem,
        "redeem_until": deadline if can_redeem else None,
    }


def export_data(user) -> dict:
    """내 데이터 내보내기용. 친구가 누구인지는 넣지 않는다."""
    code = ReferralCode.objects.filter(owner_id=user.pk).first()
    redeemed = Referral.objects.filter(invitee_id=user.pk).first()
    return {
        "code": code.code if code else None,
        "invited": [
            {
                "at": r.created_at.isoformat(),
                "status": r.status,
                "reward_days": r.reward_days,
                "rewarded_at": r.rewarded_at.isoformat() if r.rewarded_at else None,
            }
            for r in _invited(user).order_by("created_at")
        ],
        "redeemed": None
        if redeemed is None
        else {"code": redeemed.code, "at": redeemed.created_at.isoformat(), "status": redeemed.status},
    }
