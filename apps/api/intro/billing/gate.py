"""AI 뷰의 입구(비동기). 등급 한도를 확인하고, 받은 요청은 바로 1회로 센 뒤 끝나면 결과로 정리한다.

    ticket = await admit(user.pk, "translate", chars_in=...)
    if not ticket.allowed:
        return denied(ticket)
    try:
        ... LLM 호출 ...
    except Exception:
        await settle(ticket, ok=False, route=provider.name)
        raise
    await settle(ticket, ok=True, route=provider.name, chars_out=...)

- 먼저 세기 때문에 동시에 여러 요청을 보내도 한도를 넘기기 어렵다.
  PostgreSQL에서는 회원별 잠금(advisory lock)으로 순서를 맞춘다.
- 실패하면 error로 바꿔 횟수에서 빠진다. 본문은 받지 않는다.
- 시간당 안전 한도(intro.ai.quota.allow_ai)는 등급과 상관없이 먼저 적용한다.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from uuid import UUID

from asgiref.sync import sync_to_async
from django.db import connection
from django.http import JsonResponse

from intro.ai.quota import allow_ai
from intro.security.rls import owner_scope

from .entitlements import Decision, authorize, record_usage
from .models import UsageEvent


@dataclass
class Ticket:
    owner_id: UUID
    task: str
    decision: Decision
    event_id: UUID | None
    started: float

    @property
    def allowed(self) -> bool:
        return self.decision.allowed

    @property
    def tier(self) -> str:
        return self.decision.tier


def _lock(owner_id) -> None:
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 7))", [f"ai-usage:{owner_id}"])


def _admit(owner_id, task: str, chars_in: int) -> Ticket:
    with owner_scope(owner_id):
        _lock(owner_id)
        decision = authorize(owner_id, task)
        event_id = None
        if decision.allowed:
            event_id = record_usage(owner_id, task=task, decision=decision, chars_in=chars_in).pk
    return Ticket(owner_id, task, decision, event_id, time.monotonic())


async def admit(owner_id, task: str, *, chars_in: int = 0) -> Ticket:
    if not await allow_ai(owner_id):
        decision = Decision(
            False, "basic", "", "hourly_limit", "AI 요청이 너무 많습니다. 잠시 후 다시 시도하세요."
        )
        return Ticket(owner_id, task, decision, None, time.monotonic())
    return await sync_to_async(_admit)(owner_id, task, chars_in)


def _settle(
    ticket: Ticket, ok: bool, route: str, chars_out: int, fallback: bool, chars_in: int | None = None
) -> None:
    if ticket.event_id is None:
        return
    status = (
        UsageEvent.Status.ERROR
        if not ok
        else (UsageEvent.Status.FALLBACK if fallback else UsageEvent.Status.OK)
    )
    latency = int((time.monotonic() - ticket.started) * 1000)
    with owner_scope(ticket.owner_id):
        UsageEvent.objects.filter(pk=ticket.event_id, owner_id=ticket.owner_id).update(
            status=status,
            route=route[:40],
            latency_ms=max(0, latency),
            chars_out=max(0, chars_out),
            # 들어간 글자 수를 요청 뒤에야 알 때(검색으로 경험을 고르는 초안) 실제 값으로 고친다
            **({"chars_in": max(0, chars_in)} if chars_in is not None else {}),
            **({"est_cost_krw": 0} if not ok else {}),
        )


async def settle(
    ticket: Ticket,
    *,
    ok: bool,
    route: str = "",
    chars_out: int = 0,
    fallback: bool = False,
    chars_in: int | None = None,
) -> None:
    await sync_to_async(_settle)(ticket, ok, route, chars_out, fallback, chars_in)


def denied(ticket: Ticket) -> JsonResponse:
    """한도에 걸린 응답. code로 화면이 요금제 안내를 띄울지 고른다."""
    d = ticket.decision
    return JsonResponse({"detail": d.message, "code": d.reason, "plan": d.plan}, status=429)
