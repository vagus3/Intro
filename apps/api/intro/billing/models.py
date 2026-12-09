"""구독·결제·본인확인·AI 사용량.

사용자 소유 모델(RLS): Subscription, Payment, UsageEvent, IdentityVerification.
전역 모델(소유자 RLS 없음, 개인정보 없음): BillingClock, LedgerEntry, IdentityKey.
- 갱신 작업과 웹훅은 사용자 세션이 없으므로 전역 모델로 "누구의 일인지"만 찾고,
  실제 처리는 owner_scope(그 사용자) 안에서 한다.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models

from intro.common.ids import uuid7
from intro.common.models import OwnedModel
from intro.security.sealed import SealedJSON


class Plan(models.TextChoices):
    FREE = "free", "Free"
    LITE = "lite", "Lite"
    FRONTIER = "frontier", "Frontier"


class Period(models.TextChoices):
    MONTH = "month", "1개월"
    QUARTER = "quarter", "3개월"


class Subscription(OwnedModel):
    """회원당 한 행. 행이 없으면 Free다."""

    SEAL_NAMESPACE = "billing.subscription"

    class Status(models.TextChoices):
        ACTIVE = "active", "이용 중"
        PAST_DUE = "past_due", "결제 재시도 중"
        CANCELED = "canceled", "해지·환불됨"
        EXPIRED = "expired", "기간 끝남"

    plan = models.CharField(max_length=16, choices=Plan.choices, default=Plan.FREE)
    period = models.CharField(max_length=16, choices=Period.choices, default=Period.MONTH)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.EXPIRED)
    auto_renew = models.BooleanField(default=False)
    current_period_start = models.DateTimeField(null=True, blank=True)
    current_period_end = models.DateTimeField(null=True, blank=True)
    trial_started_at = models.DateTimeField(null=True, blank=True)
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    # 토스페이먼츠에 넘기는 구매자 식별값. 추측할 수 없는 무작위 값(이메일·회원 번호 아님).
    customer_key = models.CharField(max_length=64, blank=True, default="")
    retry_count = models.PositiveSmallIntegerField(default=0)
    next_retry_at = models.DateTimeField(null=True, blank=True)
    secret_ct = models.BinaryField(editable=False, null=True)
    # {"billing_key": ..., "card_company": ..., "card_number": "4330****"} — 카드 번호는 토스가 가린 값
    secret = SealedJSON("secret_ct")

    class Meta(OwnedModel.Meta):
        constraints = [models.UniqueConstraint(fields=["owner"], name="billing_subscription_owner")]


class Payment(OwnedModel):
    """결제 시도 한 건. 주문을 만들 때 pending으로 생기고 승인 결과로 바뀐다."""

    class Kind(models.TextChoices):
        ONE_TIME = "one_time", "한 번 결제"
        BILLING_FIRST = "billing_first", "자동 갱신 첫 결제"
        RENEWAL = "renewal", "자동 갱신"

    class Status(models.TextChoices):
        PENDING = "pending", "결제 대기"
        DONE = "done", "결제 완료"
        FAILED = "failed", "실패"
        CANCELED = "canceled", "전액 환불"
        PARTIAL_CANCELED = "partial_canceled", "부분 환불"

    order_id = models.CharField(max_length=64, unique=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    plan = models.CharField(max_length=16, choices=Plan.choices)
    period = models.CharField(max_length=16, choices=Period.choices)
    amount = models.PositiveIntegerField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    method = models.CharField(max_length=20, blank=True, default="")
    easy_pay_provider = models.CharField(max_length=40, blank=True, default="")
    payment_key = models.CharField(max_length=200, blank=True, default="")
    approved_at = models.DateTimeField(null=True, blank=True)
    refunded_amount = models.PositiveIntegerField(default=0)
    receipt_url = models.URLField(max_length=500, blank=True, default="")
    failure_code = models.CharField(max_length=80, blank=True, default="")
    # 이 결제로 열린 이용 기간(환불 계산용)
    period_start = models.DateTimeField(null=True, blank=True)
    period_end = models.DateTimeField(null=True, blank=True)


class UsageEvent(OwnedModel):
    """AI 사용 한 번. 본문·프롬프트는 넣지 않는다."""

    class Task(models.TextChoices):
        DRAFT = "draft", "초안"
        FEEDBACK = "feedback", "피드백"
        RECOMMEND = "recommend", "추천"
        TRANSLATE = "translate", "번역"

    class Tier(models.TextChoices):
        BASIC = "basic", "기본"
        ADVANCED = "advanced", "고급"
        FRONTIER = "frontier", "최상"

    class Status(models.TextChoices):
        OK = "ok", "성공"
        FALLBACK = "fallback", "예비 경로로 성공"
        ERROR = "error", "실패"

    task = models.CharField(max_length=16, choices=Task.choices)
    tier = models.CharField(max_length=16, choices=Tier.choices)
    plan = models.CharField(max_length=16, choices=Plan.choices, default=Plan.FREE)
    route = models.CharField(max_length=40, blank=True, default="")
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OK)
    latency_ms = models.PositiveIntegerField(default=0)
    chars_in = models.PositiveIntegerField(default=0)
    chars_out = models.PositiveIntegerField(default=0)
    est_cost_krw = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    class Meta(OwnedModel.Meta):
        indexes = [models.Index(fields=["owner", "created_at"], name="billing_usage_owner_time")]


class IdentityVerification(OwnedModel):
    """휴대폰 본인확인 결과. 이름·전화번호·CI 원문은 저장하지 않는다."""

    provider = models.CharField(max_length=20)
    verified_at = models.DateTimeField()
    birth_year = models.PositiveSmallIntegerField()
    adult = models.BooleanField(default=False)  # 확인 시점에 만 19세 이상이었는지
    ci_hash = models.CharField(max_length=64)

    class Meta(OwnedModel.Meta):
        constraints = [models.UniqueConstraint(fields=["owner"], name="billing_identity_owner")]


class BillingClock(models.Model):
    """갱신·고지·만료 작업이 처리할 회원을 찾는 전역 색인. 금액·카드 정보 없음."""

    owner = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    period_end = models.DateTimeField(null=True, blank=True)
    auto_renew = models.BooleanField(default=False)
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    next_retry_at = models.DateTimeField(null=True, blank=True)
    renewal_notice_for = models.DateTimeField(null=True, blank=True)  # 이 기간 끝에 대한 고지를 보냈는지
    trial_notice_for = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"clock {self.owner_id}"


class LedgerEntry(models.Model):
    """결제 장부(전역). 웹훅이 주문 주인을 찾는 색인이자 전자상거래법상 거래 기록(5년) 보관용.

    이름·연락처·카드 번호는 없다. 탈퇴하면 owner가 NULL이 되고 금액·일시·수단만 남는다.
    """

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    order_id = models.CharField(max_length=64, unique=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    payment_key = models.CharField(max_length=200, blank=True, default="")
    plan = models.CharField(max_length=16)
    period = models.CharField(max_length=16)
    amount = models.PositiveIntegerField()
    refunded_amount = models.PositiveIntegerField(default=0)
    method = models.CharField(max_length=20, blank=True, default="")
    status = models.CharField(max_length=20, default="pending")
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return self.order_id


class IdentityKey(models.Model):
    """한 사람(CI 해시)당 체험 한 번. CI 원문이 아니라 비밀값을 섞은 해시만 둔다."""

    ci_hash = models.CharField(max_length=64, primary_key=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    trial_used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.ci_hash[:12]
