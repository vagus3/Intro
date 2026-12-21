from __future__ import annotations

from datetime import datetime
from typing import Literal

from ninja import Field, Schema

PlanId = Literal["free", "lite", "frontier"]
PaidPlanId = Literal["lite", "frontier"]
PeriodId = Literal["month", "quarter"]


class PlanPrice(Schema):
    month: int = Field(description="1개월 가격(원, 부가세 포함).")
    quarter: int = Field(description="3개월 가격(원, 부가세 포함).")


class PlanOut(Schema):
    id: PlanId
    name: str
    price: PlanPrice
    tier: str = Field(description="AI 라우팅 단계: basic, advanced, frontier.")
    limits: dict[str, int] = Field(description="daily, hourly, frontier(기간당 프론티어 작업 수).")


class TrialOut(Schema):
    plan: PlanId
    days: int
    frontier: int


class ReferralTermsOut(Schema):
    days: int = Field(description="친구 한 명이 가입을 마칠 때마다 초대한 회원이 더 받는 일수.")
    redeem_days: int = Field(description="친구가 가입하고 초대 코드를 입력할 수 있는 날 수.")


class PlansOut(Schema):
    currency: str
    plans: list[PlanOut]
    trial: TrialOut
    referral: ReferralTermsOut
    refund_days: int
    minimum_age: int


class ClientKeys(Schema):
    payment: str = Field(description="결제위젯 클라이언트 키(공개 값). 가짜 결제면 빈 값.")
    billing: str = Field(description="자동결제(빌링) 클라이언트 키(공개 값). 가짜 결제면 빈 값.")


class ConfigOut(Schema):
    enabled: bool = Field(description="결제를 받을 수 있는지. false면 요금제 화면은 '결제 준비 중'.")
    provider: str = Field(description="off, fake, toss.")
    identity_required: bool = Field(description="처음 결제 전에 휴대폰 본인확인이 필요한지.")
    identity_provider: str = Field(description="off, fake, toss_cert.")
    trial_available: bool = Field(description="체험을 시작할 수 있는 환경인지(결제와 본인확인이 모두 켜짐).")
    client_keys: ClientKeys


class UsageOut(Schema):
    today: int = Field(description="오늘(한국 시간 자정부터) 쓴 AI 횟수. 실패는 세지 않음.")
    daily_limit: int
    hour: int = Field(description="최근 1시간 동안 쓴 횟수.")
    hourly_limit: int = Field(description="0이면 시간당 한도 없음(Free는 하루 한도만).")
    frontier_used: int = Field(description="이번 기간(또는 체험)에 쓴 프론티어 작업 수.")
    frontier_limit: int
    month: int = Field(description="이번 달(1일부터) 쓴 횟수.")


class IdentityOut(Schema):
    verified: bool
    verified_at: datetime | None = None
    adult: bool | None = None


class CardOut(Schema):
    company: str
    number: str = Field(description="토스페이먼츠가 가린 카드 번호(예: 4330****).")


class NextPaymentOut(Schema):
    at: datetime
    amount: int


class PaymentIssueOut(Schema):
    reason: Literal["card_unusable", "insufficient", "temporary"] = Field(
        description="card_unusable: 카드 교체 필요, insufficient: 한도·잔액 부족, temporary: 그 밖."
    )
    message: str
    retry_at: datetime | None = Field(description="다음 결제 시도 시각(없으면 null).")
    ends_at: datetime | None = Field(description="이 시각까지 해결하지 않으면 유료 등급이 끝날 수 있는 날.")


class PlanStatusOut(Schema):
    payment_issue: PaymentIssueOut | None = Field(
        default=None, description="자동 결제가 실패해 다시 시도하는 중이면 사유(아니면 null)."
    )
    plan: PlanId = Field(description="지금 등급. 구독이 없거나 끝났으면 free.")
    plan_name: str
    status: Literal["free", "active", "past_due", "trial"]
    trial: bool
    trial_used: bool = Field(description="체험을 이미 썼는지(다시 시작할 수 없음).")
    period: PeriodId | None = None
    period_start: datetime | None = None
    period_end: datetime | None = None
    auto_renew: bool
    card: CardOut | None = None
    next_payment: NextPaymentOut | None = None
    usage: UsageOut
    identity: IdentityOut
    enforced: bool = Field(description="등급 한도를 적용 중인지(결제가 꺼져 있으면 false).")


class PaymentOut(Schema):
    order_id: str
    kind: str
    plan: str
    period: str
    amount: int
    refunded_amount: int
    status: str
    method: str
    easy_pay_provider: str
    approved_at: datetime | None
    receipt_url: str
    period_start: datetime | None
    period_end: datetime | None
    created_at: datetime


class OrderIn(Schema):
    plan: PaidPlanId
    period: PeriodId


class OrderOut(Schema):
    order_id: str = Field(description="토스페이먼츠 orderId로 그대로 쓴다.")
    order_name: str
    amount: int
    customer_key: str = Field(description="결제위젯 customerKey(무작위 값).")


class ConfirmIn(Schema):
    payment_key: str = Field(min_length=1, max_length=200)
    order_id: str = Field(min_length=6, max_length=64, pattern=r"^[A-Za-z0-9_=-]+$")
    amount: int = Field(ge=0)


class ConfirmOut(Schema):
    payment: PaymentOut
    me: PlanStatusOut


class AutoStartOut(Schema):
    customer_key: str = Field(description="requestBillingAuth의 customerKey.")
    plan: PaidPlanId
    period: PeriodId
    order_name: str
    amount: int


class AutoCompleteIn(Schema):
    auth_key: str = Field(min_length=1, max_length=300)
    customer_key: str = Field(min_length=2, max_length=300)
    plan: PaidPlanId
    period: PeriodId


class AutoCompleteOut(Schema):
    payment: PaymentOut | None = Field(
        description="이번에 결제한 건. 같은 등급 이용 중이라 카드만 등록했으면 null."
    )
    me: PlanStatusOut


class CardStartOut(Schema):
    customer_key: str = Field(description="requestBillingAuth의 customerKey.")


class CardCompleteIn(Schema):
    auth_key: str = Field(min_length=1, max_length=300)
    customer_key: str = Field(min_length=2, max_length=300)


class AutoRenewIn(Schema):
    enabled: bool


class IdentityStartOut(Schema):
    tx_id: str
    auth_url: str = Field(description="표준창 주소. 가짜 본인확인은 빈 값(화면이 바로 complete를 부름).")
    provider: str


class IdentityCompleteIn(Schema):
    tx_id: str = Field(min_length=1, max_length=200)


class RedeemedOut(Schema):
    code: str = Field(description="내가 입력한 초대 코드.")
    status: Literal["pending", "rewarded", "rejected"] = Field(
        description="pending: 내 본인확인을 기다림, rewarded: 초대한 친구가 보상을 받음, "
        "rejected: 보상 대상 아님."
    )
    redeemed_at: datetime


class ReferralOut(Schema):
    available: bool = Field(description="친구 초대를 쓸 수 있는지(결제와 본인확인이 모두 켜짐).")
    code: str | None = Field(
        description="내 초대 코드(8자). 휴대폰 본인확인을 마친 회원만 받고, "
        "그 전이거나 초대가 닫혀 있으면 null."
    )
    reward_days: int = Field(description="친구 한 명마다 더 받는 일수.")
    redeem_days: int = Field(description="친구가 가입하고 코드를 입력할 수 있는 날 수.")
    invited: int = Field(description="내 코드를 입력한 친구 수.")
    rewarded: int = Field(description="본인확인을 마쳐 보상이 된 친구 수.")
    pending: int = Field(description="아직 본인확인을 하지 않은 친구 수.")
    earned_days: int = Field(description="지금까지 받은 보상 일수.")
    bonus_days: int = Field(description="체험 전에 받아 둔 일수. 체험을 시작하면 체험 기간에 더해져요.")
    redeemed: RedeemedOut | None = Field(description="내가 입력한 초대 코드(없으면 null).")
    can_redeem: bool = Field(
        description="지금 초대 코드를 입력할 수 있는지(가입 뒤 기간 안, 아직 입력 안 함)."
    )
    redeem_until: datetime | None = Field(description="초대 코드를 입력할 수 있는 마지막 시각.")


class RedeemIn(Schema):
    code: str = Field(
        min_length=1, max_length=32, description="친구에게 받은 초대 코드. 하이픈·띄어쓰기는 무시."
    )


class RefundQuoteOut(Schema):
    amount: int
    reason: str = Field(description="unused_within_7_days, prorated, monthly_used, no_payment.")
    message: str
    order_id: str | None = None


class RefundOut(Schema):
    refund: RefundQuoteOut
    me: PlanStatusOut
