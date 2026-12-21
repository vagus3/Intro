"""구독·결제 API (/api/v1/billing/...).

공개(로그인 불필요)
GET  /billing/plans            요금제 카탈로그(plans.json)
GET  /billing/config           결제·본인확인을 켰는지, 공개 클라이언트 키

로그인 필요
GET  /billing/me               지금 등급(기본 Free)·기간·자동 갱신·사용량·본인확인 상태
GET  /billing/payments         결제 내역(최신순 24건)
POST /billing/identity/start   휴대폰 본인확인 시작
POST /billing/identity/complete
POST /billing/trial            7일 체험 시작(한 사람당 한 번)
POST /billing/orders           한 번 결제 주문 만들기(금액은 서버가 정함)
POST /billing/orders/confirm   결제위젯 successUrl에서 받은 값으로 승인
POST /billing/auto/start       자동 갱신(카드 등록) 시작
POST /billing/auto/complete    카드 등록 결과(authKey)로 빌링키 발급 + 첫 결제
POST /billing/auto-renew       자동 갱신 켜기·끄기
POST /billing/card/start       카드 교체 시작(결제 없음)
POST /billing/card/complete    새 카드 등록(authKey로 빌링키 발급, 결제 없음)
DELETE /billing/card           등록한 카드 삭제 + 자동 갱신 끄기
GET  /billing/refund-quote     지금 환불하면 돌려받는 금액
POST /billing/refund           환불(남은 기간 해지)
GET  /billing/referral         친구 초대: 내 초대 코드·현황, 내가 입력한 코드
POST /billing/referral/redeem  친구의 초대 코드 입력(가입하고 7일 안, 한 번)

웹훅(POST /api/v1/billing/webhook)은 Ninja 밖의 일반 뷰다(webhook.py).
"""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone
from ninja import Router

from intro.openapi import CSRF_FAILED, UNAUTHORIZED, ErrorItem, docs

from . import entitlements, gateway, identity, plans, referrals, service
from .models import Payment, Subscription
from .schemas import (
    AutoCompleteIn,
    AutoCompleteOut,
    AutoRenewIn,
    AutoStartOut,
    CardCompleteIn,
    CardStartOut,
    ConfigOut,
    ConfirmIn,
    ConfirmOut,
    IdentityCompleteIn,
    IdentityOut,
    IdentityStartOut,
    OrderIn,
    OrderOut,
    PaymentOut,
    PlansOut,
    PlanStatusOut,
    RedeemIn,
    ReferralOut,
    RefundOut,
    RefundQuoteOut,
)
from .service import BillingError

TAG = "구독·결제"
router = Router(tags=[TAG])

UNAVAILABLE: ErrorItem = (503, '결제가 꺼져 있음. 본문 `{"detail": ..., "code": "billing_unavailable"}`.')
IDENTITY: ErrorItem = (
    403,
    "처음 결제 전 본인확인이 필요함(`identity_required`) 또는 만 19세 미만(`minor`). 본문에 `code`가 있음.",
)
CONFLICT: ErrorItem = (
    409,
    "다른 등급 이용 중(`plan_conflict`), 체험을 이미 씀(`trial_used`), 처리된 주문(`order_closed`), "
    "환불할 수 없음(`not_refundable`) 등. 본문에 `code`가 있음.",
)
PAYMENT_FAILED: ErrorItem = (402, "대행사가 결제를 거절함(`payment_failed`, `card_register_failed`).")
BAD_REQUEST: ErrorItem = (400, "금액이 주문과 다름(`amount_mismatch`), 잘못된 요금제(`invalid_plan`) 등.")
REFERRAL_ERRORS: list[ErrorItem] = [
    (400, "초대 코드 형식이 잘못됨."),
    (404, "없는 초대 코드(`referral_invalid`)."),
    (
        409,
        "이미 초대 코드를 입력함(`referral_used`), 내 코드(`referral_self`), 가입하고 입력 기간이 지남"
        "(`referral_expired`). 본문에 `code`가 있음.",
    ),
    (429, "짧은 시간에 너무 여러 번 입력함(`referral_rate_limited`)."),
    (
        503,
        '친구 초대가 닫혀 있음(결제·본인확인 꺼짐). 본문 `{"detail": ..., "code": "referral_unavailable"}`.',
    ),
]
LIST_LIMIT = 24


def _require_enabled() -> None:
    if not gateway.enabled():
        raise BillingError(503, "billing_unavailable", "결제를 준비하고 있어요. 지금은 무료로 쓸 수 있어요.")


def _identity_payload(user) -> dict:
    iv = service.identity_of(user)
    if iv is None:
        return {"verified": False, "verified_at": None, "adult": None}
    return {
        "verified": True,
        "verified_at": iv.verified_at,
        "adult": service.is_adult(iv, timezone.localdate()),
    }


def me_payload(user) -> dict:
    now = timezone.now()
    state = entitlements.standing(user.pk, now)
    sub: Subscription | None = state.subscription
    plan = plans.plan(state.plan)
    card = None
    secret = sub.secret if sub is not None and sub.secret_ct is not None else None
    if secret and secret.get("billing_key"):
        card = {"company": secret.get("card_company", ""), "number": secret.get("card_number", "")}
    next_payment = None
    if sub is not None and state.auto_renew and not state.trial and state.period_end and card:
        next_payment = {"at": state.period_end, "amount": plan.amount(sub.period)}
    trial_used = service.trial_used(user.pk, sub)
    payment_issue = None
    if state.status == "past_due" and sub is not None:
        reason = service.latest_failure_reason(user.pk) or "temporary"
        payment_issue = {
            "reason": reason,
            "message": service.REASON_TEXT[reason],
            "retry_at": sub.next_retry_at,
            "ends_at": state.period_end + sum(service.RETRY_DELAYS, timedelta())
            if state.period_end
            else None,
        }
    return {
        "payment_issue": payment_issue,
        "plan": state.plan,
        "plan_name": plan.name,
        "status": state.status,
        "trial": state.trial,
        "trial_used": trial_used,
        "period": state.period,
        "period_start": state.period_start,
        "period_end": state.period_end,
        "auto_renew": state.auto_renew,
        "card": card,
        "next_payment": next_payment,
        "usage": entitlements.usage(user.pk, now, state),
        "identity": _identity_payload(user),
        "enforced": entitlements.enforced(),
    }


@router.get(
    "/plans",
    auth=None,
    response=PlansOut,
    operation_id="listPlans",
    summary="요금제 목록",
    description="Free·Lite·Frontier 가격(원, 부가세 포함)과 한도, 체험·환불 기준. 로그인 없이 볼 수 있어요.",
)
def list_plans(request):
    return plans.catalog()


@router.get(
    "/config",
    auth=None,
    response=ConfigOut,
    operation_id="getBillingConfig",
    summary="결제 설정",
    description="결제와 본인확인을 켰는지, 결제위젯에 쓸 공개 클라이언트 키. 시크릿 키는 내려가지 않아요.",
)
def billing_config(request):
    return {
        "enabled": gateway.enabled(),
        "provider": gateway.provider_name(),
        "identity_required": identity.required(),
        "identity_provider": identity.provider_name(),
        "trial_available": gateway.enabled() and identity.required(),
        "client_keys": gateway.client_keys(),
    }


@router.get(
    "/me",
    response=PlanStatusOut,
    operation_id="getMyPlan",
    summary="내 구독·사용량",
    description=(
        "지금 등급(구독이 없으면 Free), 이용 기간, 자동 갱신, 등록 카드(가린 번호), AI 사용량, 본인확인 상태."
    ),
    openapi_extra=docs(UNAUTHORIZED),
)
def my_plan(request):
    return me_payload(request.user)


@router.get(
    "/payments",
    response=list[PaymentOut],
    operation_id="listMyPayments",
    summary="결제 내역",
    description="완료·실패·환불된 결제를 최신순으로 24건까지. 결제창을 열고 끝내지 않은 주문은 빠져요.",
    openapi_extra=docs(UNAUTHORIZED),
)
def my_payments(request):
    return (
        Payment.objects.for_owner(request.user)
        .exclude(status=Payment.Status.PENDING)
        .order_by("-created_at")[:LIST_LIMIT]
    )


@router.post(
    "/identity/start",
    response=IdentityStartOut,
    operation_id="startIdentity",
    summary="본인확인 시작",
    description=(
        "휴대폰 본인확인(토스인증 표준창)을 시작해요. 이름·전화번호는 표준창에서만 입력하고 "
        "서버는 받지 않아요."
    ),
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, UNAVAILABLE),
)
def identity_start(request):
    if not identity.required():
        raise BillingError(503, "identity_unavailable", "본인확인이 꺼져 있어요.")
    started = service.start_identity(request.user)
    return {"tx_id": started.tx_id, "auth_url": started.auth_url, "provider": identity.provider_name()}


@router.post(
    "/identity/complete",
    response=IdentityOut,
    operation_id="completeIdentity",
    summary="본인확인 결과 저장",
    description="확인 시각·출생 연도·CI 해시만 저장해요. 만 19세 미만이면 403 `minor`(무료 기능은 그대로).",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, IDENTITY, UNAVAILABLE),
)
def identity_complete(request, payload: IdentityCompleteIn):
    if not identity.required():
        raise BillingError(503, "identity_unavailable", "본인확인이 꺼져 있어요.")
    service.complete_identity(request.user, payload.tx_id)
    return _identity_payload(request.user)


@router.post(
    "/trial",
    response=PlanStatusOut,
    operation_id="startTrial",
    summary="7일 체험 시작",
    description="Frontier를 7일 동안(프론티어 작업 10회) 써요. 카드 등록·자동 결제 없음. 한 사람당 한 번.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, IDENTITY, CONFLICT, UNAVAILABLE),
)
def start_trial(request):
    service.start_trial(request.user)
    return me_payload(request.user)


@router.post(
    "/orders",
    response=OrderOut,
    operation_id="createOrder",
    summary="한 번 결제 주문",
    description="1개월 또는 3개월 이용권 주문을 만들어요. 금액은 서버가 정하고, 승인할 때 다시 비교해요.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, BAD_REQUEST, IDENTITY, CONFLICT, UNAVAILABLE),
)
def create_order(request, payload: OrderIn):
    _require_enabled()
    payment, sub = service.create_order(request.user, payload.plan, payload.period)
    return {
        "order_id": payment.order_id,
        "order_name": plans.order_name(payload.plan, payload.period),
        "amount": payment.amount,
        "customer_key": sub.customer_key,
    }


@router.post(
    "/orders/confirm",
    response=ConfirmOut,
    operation_id="confirmOrder",
    summary="결제 승인",
    description=(
        "결제위젯 successUrl로 돌아온 paymentKey·orderId·amount로 승인해요. 금액이 주문과 다르면 승인하지 "
        "않아요(400 `amount_mismatch`). 같은 값으로 다시 불러도 한 번만 결제돼요."
    ),
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, BAD_REQUEST, PAYMENT_FAILED, CONFLICT, UNAVAILABLE),
)
def confirm_order(request, payload: ConfirmIn):
    _require_enabled()
    payment = service.confirm_order(
        request.user, payment_key=payload.payment_key, order_id=payload.order_id, amount=payload.amount
    )
    return {"payment": payment, "me": me_payload(request.user)}


@router.post(
    "/auto/start",
    response=AutoStartOut,
    operation_id="startAutoRenew",
    summary="자동 갱신 시작(카드 등록)",
    description="카드 자동결제 등록창(requestBillingAuth)에 쓸 customerKey를 돌려줘요.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, BAD_REQUEST, IDENTITY, CONFLICT, UNAVAILABLE),
)
def auto_start(request, payload: OrderIn):
    _require_enabled()
    sub = service.start_auto(request.user, payload.plan, payload.period)
    return {
        "customer_key": sub.customer_key,
        "plan": payload.plan,
        "period": payload.period,
        "order_name": plans.order_name(payload.plan, payload.period),
        "amount": plans.plan(payload.plan).amount(payload.period),
    }


@router.post(
    "/auto/complete",
    response=AutoCompleteOut,
    operation_id="completeAutoRenew",
    summary="카드 등록 완료 + 첫 결제",
    description=(
        "등록창 successUrl의 authKey로 빌링키를 발급받아 봉인 저장하고 첫 달(또는 3개월)을 결제해요. "
        "같은 등급을 한 번 결제로 이용 중이면 카드만 등록하고 기간이 끝날 때 결제해요."
    ),
    openapi_extra=docs(
        UNAUTHORIZED, CSRF_FAILED, BAD_REQUEST, PAYMENT_FAILED, IDENTITY, CONFLICT, UNAVAILABLE
    ),
)
def auto_complete(request, payload: AutoCompleteIn):
    _require_enabled()
    _, payment = service.complete_auto(
        request.user,
        auth_key=payload.auth_key,
        customer_key=payload.customer_key,
        plan_id=payload.plan,
        period=payload.period,
    )
    return {"payment": payment, "me": me_payload(request.user)}


@router.post(
    "/auto-renew",
    response=PlanStatusOut,
    operation_id="setAutoRenew",
    summary="자동 갱신 켜기·끄기",
    description=(
        "끄면 지금 기간이 끝날 때 Free로 돌아가고 더 결제되지 않아요. 켜려면 등록한 카드가 있어야 해요."
    ),
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, CONFLICT),
)
def auto_renew(request, payload: AutoRenewIn):
    service.set_auto_renew(request.user, payload.enabled)
    return me_payload(request.user)


@router.post(
    "/card/start",
    response=CardStartOut,
    operation_id="startCardChange",
    summary="카드 교체 시작",
    description="이용 중인 유료 등급이 있을 때 카드 등록창에 쓸 customerKey를 돌려줘요. 결제는 하지 않아요.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, IDENTITY, CONFLICT, UNAVAILABLE),
)
def card_start(request):
    _require_enabled()
    sub = service.start_card_change(request.user)
    return {"customer_key": sub.customer_key}


@router.post(
    "/card/complete",
    response=PlanStatusOut,
    operation_id="completeCardChange",
    summary="카드 교체 완료",
    description="등록창 successUrl의 authKey로 새 빌링키를 발급해 카드만 바꿔요. 결제는 하지 않아요.",
    openapi_extra=docs(
        UNAUTHORIZED, CSRF_FAILED, BAD_REQUEST, PAYMENT_FAILED, IDENTITY, CONFLICT, UNAVAILABLE
    ),
)
def card_complete(request, payload: CardCompleteIn):
    _require_enabled()
    service.replace_card(request.user, auth_key=payload.auth_key, customer_key=payload.customer_key)
    return me_payload(request.user)


@router.delete(
    "/card",
    response=PlanStatusOut,
    operation_id="removeCard",
    summary="등록한 카드 삭제",
    description="저장한 카드를 지우고 자동 갱신을 꺼요. 이미 낸 기간은 끝까지 쓸 수 있어요.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED),
)
def card_remove(request):
    service.remove_card(request.user)
    return me_payload(request.user)


def _quote_payload(quote: service.RefundQuote) -> dict:
    return {
        "amount": quote.amount,
        "reason": quote.reason,
        "message": quote.message,
        "order_id": quote.payment.order_id if quote.payment else None,
    }


@router.get(
    "/refund-quote",
    response=RefundQuoteOut,
    operation_id="getRefundQuote",
    summary="환불 예상 금액",
    description=(
        "결제 후 7일 안이고 유료 AI를 쓰지 않았으면 전액. 3개월권은 시작된 달을 월 정가로 빼고 돌려줘요. "
        "월 결제는 그 밖에는 환불되지 않아요(자동 갱신만 끔)."
    ),
    openapi_extra=docs(UNAUTHORIZED),
)
def refund_quote(request):
    return _quote_payload(service.refund_quote(request.user))


@router.post(
    "/refund",
    response=RefundOut,
    operation_id="refund",
    summary="환불하고 해지",
    description="환불 예상 금액만큼 결제를 취소하고 지금 Free로 돌아가요.",
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, CONFLICT, UNAVAILABLE),
)
def refund(request):
    _require_enabled()
    quote = service.refund(request.user)
    return {"refund": _quote_payload(quote), "me": me_payload(request.user)}


@router.get(
    "/referral",
    response=ReferralOut,
    operation_id="getReferral",
    summary="친구 초대",
    description=(
        "내 초대 코드와 현황(가입한 친구·받은 일수), 내가 입력한 초대 코드. "
        "초대 코드는 휴대폰 본인확인을 마친 회원에게 처음 열 때 만들어져요. "
        "결제와 본인확인이 켜져 있을 때만 열려요(`available`)."
    ),
    openapi_extra=docs(UNAUTHORIZED),
)
def referral(request):
    return referrals.status_for(request.user)


@router.post(
    "/referral/redeem",
    response=ReferralOut,
    operation_id="redeemReferral",
    summary="초대 코드 입력",
    description=(
        "가입하고 7일 안에 친구의 초대 코드를 한 번 입력해요. "
        "휴대폰 본인확인을 마친 처음 보는 사람이면 초대한 친구가 7일을 더 받아요"
        "(체험 중이면 체험 연장, 체험을 다 썼으면 Frontier 7일, 유료 이용 중이면 기간 연장, "
        "체험 전이면 체험을 시작할 때 더함). 이미 본인확인을 했으면 바로 판정해요."
    ),
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, *REFERRAL_ERRORS),
)
def referral_redeem(request, payload: RedeemIn):
    referrals.redeem(request.user, payload.code)
    return referrals.status_for(request.user)
