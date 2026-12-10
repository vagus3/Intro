"""지금 등급과 AI 사용 허용 여부. 구독 행이 없거나 기간이 끝났으면 Free다.

| 등급 | 허용 | 라우팅 단계(tier) |
| Free | 하루 5회(한국 시간 자정 기준, 모든 AI 작업 합산) | basic |
| Lite | 시간당 60회, 하루 300회 | advanced |
| Frontier | Lite와 같음. 초안·피드백은 남은 프론티어 작업이 있으면 frontier | frontier/advanced |
| 체험 | 7일 동안 Frontier, 프론티어 작업 10회(초대로 늘면 7일마다 10회 더) | frontier/advanced |

사용 기록(UsageEvent)으로 센다. 실패(error)는 세지 않는다.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

from . import plans
from .models import Plan, Subscription, UsageEvent

KST = ZoneInfo("Asia/Seoul")
FRONTIER_TASKS = {UsageEvent.Task.DRAFT, UsageEvent.Task.FEEDBACK}
# 요청 한 번의 원가 추정(원). 0단계 실측으로 바꾼다.
COST_PER_REQUEST = {"basic": Decimal("0.5"), "advanced": Decimal("2"), "frontier": Decimal("20")}


@dataclass
class Standing:
    plan: str  # free · lite · frontier (체험 중이면 frontier)
    status: str  # free · active · past_due · trial
    trial: bool
    period: str | None
    period_start: datetime | None
    period_end: datetime | None
    auto_renew: bool
    subscription: Subscription | None


def standing(owner_id, now: datetime | None = None) -> Standing:
    """owner_scope(owner_id) 안에서 부른다."""
    now = now or timezone.now()
    sub = Subscription.objects.filter(owner_id=owner_id).first()
    if sub is None:
        return Standing("free", "free", False, None, None, None, False, None)
    # 자동 결제를 다시 시도하는 동안(past_due, 최대 3일)은 혜택을 유지한다. 마지막 시도도 실패하면 expired.
    in_period = sub.plan != Plan.FREE and (
        (
            sub.status == Subscription.Status.ACTIVE
            and sub.current_period_end is not None
            and sub.current_period_end > now
        )
        or sub.status == Subscription.Status.PAST_DUE
    )
    if in_period:
        return Standing(
            sub.plan,
            sub.status,
            False,
            sub.period,
            sub.current_period_start,
            sub.current_period_end,
            sub.auto_renew,
            sub,
        )
    if sub.trial_ends_at and sub.trial_started_at and sub.trial_started_at <= now < sub.trial_ends_at:
        return Standing("frontier", "trial", True, None, sub.trial_started_at, sub.trial_ends_at, False, sub)
    return Standing("free", "free", False, None, None, None, False, sub)


def _kst_midnight(now: datetime) -> datetime:
    local = now.astimezone(KST)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


def _counted(owner_id):
    return UsageEvent.objects.filter(owner_id=owner_id).exclude(status=UsageEvent.Status.ERROR)


def usage(owner_id, now: datetime | None = None, state: Standing | None = None) -> dict:
    """화면·판단에 쓰는 사용량 요약."""
    now = now or timezone.now()
    state = state or standing(owner_id, now)
    plan = plans.plan(state.plan)
    events = _counted(owner_id)
    today = events.filter(created_at__gte=_kst_midnight(now)).count()
    hour = events.filter(created_at__gte=now - timedelta(hours=1)).count()
    frontier_used = 0
    frontier_limit = 0
    if state.plan == "frontier":
        if state.trial:
            # 7일 = 프론티어 작업 10회. 친구 초대로 체험이 늘거나 다시 열리면 7일마다 10회씩 더한다.
            trial = plans.trial()
            weeks = 1
            if state.period_start and state.period_end:
                weeks = max(1, round((state.period_end - state.period_start).days / trial["days"]))
            frontier_limit = trial["frontier"] * weeks
        else:
            # 월 100회: 3개월 결제나 이어 붙인 기간은 개월 수만큼 늘린다(30일 = 1개월).
            months = 1
            if state.period_start and state.period_end:
                months = max(1, round((state.period_end - state.period_start).days / 30))
            frontier_limit = plan.limits.get("frontier", 0) * months
        window = Q(created_at__gte=state.period_start) if state.period_start else Q()
        if state.period_end:
            window &= Q(created_at__lt=state.period_end)
        frontier_used = events.filter(window, tier=UsageEvent.Tier.FRONTIER).count()
    month_start = _kst_midnight(now).replace(day=1)
    return {
        "today": today,
        "daily_limit": plan.limits.get("daily", 0),
        "hour": hour,
        "hourly_limit": plan.limits.get("hourly", 0),
        "frontier_used": frontier_used,
        "frontier_limit": frontier_limit,
        "month": events.filter(created_at__gte=month_start).count(),
    }


@dataclass
class Decision:
    allowed: bool
    tier: str
    plan: str
    reason: str = ""  # daily_limit · hourly_limit
    message: str = ""


def enforced() -> bool:
    """등급 한도는 결제를 켠 뒤에만 적용한다. 결제가 꺼져 있으면(출시 전) 기존 시간당 안전 한도만 쓴다."""
    from .gateway import enabled

    return enabled()


def authorize(owner_id, task: str, now: datetime | None = None) -> Decision:
    """AI 요청을 받을지와 어느 단계로 보낼지. owner_scope 안에서 부른다."""
    now = now or timezone.now()
    state = standing(owner_id, now)
    plan = plans.plan(state.plan)
    if not enforced():
        return Decision(True, plan.tier, state.plan)
    used = usage(owner_id, now, state)
    if state.plan == "free":
        if used["today"] >= plan.limits["daily"]:
            return Decision(
                False,
                "basic",
                "free",
                "daily_limit",
                f"무료 AI는 하루 {plan.limits['daily']}회까지예요. "
                "내일 다시 쓰거나 Lite·Frontier로 바꿔 보세요.",
            )
        return Decision(True, "basic", "free")
    if used["hour"] >= plan.limits["hourly"]:
        return Decision(
            False, "advanced", state.plan, "hourly_limit", "AI 요청이 많아요. 잠시 뒤 다시 시도하세요."
        )
    if used["today"] >= plan.limits["daily"]:
        return Decision(
            False, "advanced", state.plan, "daily_limit", "오늘 쓸 수 있는 AI 횟수를 모두 썼어요."
        )
    if state.plan == "frontier" and task in FRONTIER_TASKS and used["frontier_used"] < used["frontier_limit"]:
        return Decision(True, "frontier", "frontier")
    return Decision(True, "advanced", state.plan)


def record_usage(
    owner_id,
    *,
    task: str,
    decision: Decision,
    status: str = UsageEvent.Status.OK,
    route: str = "",
    latency_ms: int = 0,
    chars_in: int = 0,
    chars_out: int = 0,
) -> UsageEvent:
    """owner_scope 안에서 부른다. 본문은 받지 않는다."""
    cost = (
        COST_PER_REQUEST.get(decision.tier, Decimal("0"))
        if status != UsageEvent.Status.ERROR
        else Decimal("0")
    )
    return UsageEvent.objects.create(
        owner_id=owner_id,
        task=task,
        tier=decision.tier,
        plan=decision.plan,
        route=route[:40],
        status=status,
        latency_ms=max(0, int(latency_ms)),
        chars_in=max(0, chars_in),
        chars_out=max(0, chars_out),
        est_cost_krw=cost,
    )


def used_paid_features_since(owner_id, since: datetime) -> bool:
    """환불 판단: 이 시각 이후 유료 단계(advanced·frontier) AI를 썼는지."""
    return (
        _counted(owner_id)
        .filter(created_at__gte=since, tier__in=[UsageEvent.Tier.ADVANCED, UsageEvent.Tier.FRONTIER])
        .exists()
    )
