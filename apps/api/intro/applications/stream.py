"""AI 초안 생성 스트림(Server-Sent Events).

POST /api/v1/answers/{answer_id}/generate  body: {"experience_ids": [...], "tone": "..."}
응답 이벤트: delta(조각) → done(최종 텍스트·분량 상태·근거) | error

- experience_ids를 보내면 그 경험(최대 6개)을 쓴다. 보내지 않으면 내 경험 카드(최근 200개) 가운데
  문항에 맞는 것을 검색해 6개까지 고른다(intro.ai.retrieval). 예전처럼 '앞에서 6개'를 쓰지 않는다.

- Django 비동기 뷰 + ASGI 서버(granian/uvicorn)에서 동작.
  Ninja가 아닌 일반 Django 뷰라서 CSRF 미들웨어가 그대로 검사한다.
- DB 접근은 owner_scope(RLS 컨텍스트) 안에서 sync_to_async로 처리하고, 스트리밍 중에는 DB를 잡지 않는다.
- 생성 결과는 AnswerVersion(source=ai)으로만 저장한다. 답변 반영은 사용자가 '적용'할 때.
"""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from uuid import UUID

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import transaction
from django.http import JsonResponse, StreamingHttpResponse
from django.views.decorators.http import require_POST

from intro import textrules
from intro.ai.pipeline import (
    ExperienceSnippet,
    GenerationContext,
    StreamingUnmasker,
    build_prompt,
    fit_to_limit,
    rule_kwargs,
)
from intro.ai.prompts import strip_citations
from intro.ai.retrieval import Candidate, Query, get_embedder, retrieve
from intro.ai.routing import get_route, route_info
from intro.audit.service import record
from intro.billing.gate import Ticket, admit, denied, settle
from intro.formspec.context import knowledge_block
from intro.formspec.retrieve import match_question
from intro.notify.push import notify_owner
from intro.security.rls import owner_scope
from intro.vault.models import Experience, Profile
from intro.vault.resume import known_pii

from .models import Answer, AnswerVersion

logger = logging.getLogger(__name__)
MAX_EXPERIENCES = 6
MAX_CANDIDATES = 200  # 경험을 고르지 않았을 때 검색할 후보 수(최근에 고친 순)


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@dataclass
class Loaded:
    ctx: GenerationContext
    answer: Answer
    # 경험을 고르지 않았으면 검색할 후보(id → 제목·STAR). 골랐으면 비어 있고 ctx.experiences가 이미 차 있다.
    pool: dict[UUID, tuple[str, dict, list[str]]] = field(default_factory=dict)
    query: Query | None = None


def _load_context(user, answer_id: UUID, experience_ids: list[UUID], tone: str) -> Loaded:
    with owner_scope(user.pk):
        answer = Answer.objects.for_owner(user).select_related("question__posting").get(pk=answer_id)
        question, posting = answer.question, answer.question.posting
        experiences = Experience.objects.for_owner(user)
        profile = Profile.objects.for_owner(user).first()
        snippets: list[ExperienceSnippet] = []
        pool: dict[UUID, tuple[str, dict, list[str]]] = {}
        if experience_ids:
            for i, e in enumerate(experiences.filter(pk__in=experience_ids)[:MAX_EXPERIENCES]):
                snippets.append(ExperienceSnippet(ref=f"E{i + 1}", id=e.id, title=e.title, star=e.star))
        else:
            for e in experiences.order_by("-updated_at")[:MAX_CANDIDATES]:
                pool[e.id] = (e.title, e.star or {}, list(e.tags or []))
        types = match_question(question.prompt, limit=1)
        ctx = GenerationContext(
            question=question.prompt,
            limit_max=question.limit_max,
            limit_basis=question.limit_basis,
            rule=question.count_rule or {},
            company=posting.company,
            role=posting.role,
            experiences=snippets,
            user_name=((profile.data or {}).get("name") if profile else None),
            tone=tone,
            known_entities=known_pii(user),
            # 공고의 사이트(source)와 문항으로 양식 기준·문항 유형 안내를 붙인다(intro.formspec)
            knowledge=knowledge_block(posting.source, question.prompt),
        )
        query = Query(
            question=question.prompt, role=posting.role, question_type=types[0].type_id if types else None
        )
        return Loaded(ctx, answer, pool, query)


def _select(loaded: Loaded) -> str:
    """경험을 고르지 않았으면 문항에 맞는 경험을 검색해 ctx.experiences를 채운다. 검색 방식을 돌려준다."""
    if not loaded.pool or loaded.query is None:
        return "chosen" if loaded.ctx.experiences else "none"
    ctx = loaded.ctx
    entities = list(ctx.known_entities) + ([("NAME", ctx.user_name)] if ctx.user_name else [])
    candidates = [
        Candidate(str(eid), title, "\n".join([*(v for v in star.values() if v), " ".join(tags)]))
        for eid, (title, star, tags) in loaded.pool.items()
    ]
    found = retrieve(
        loaded.query,
        candidates,
        limit=MAX_EXPERIENCES,
        embedder=get_embedder(),
        mask=lambda text: textrules.mask_pii(text, entities)[0],
    )
    by_id = {str(eid): eid for eid in loaded.pool}
    ctx.experiences = []
    for index, hit_id in enumerate(found.ids, 1):
        eid = by_id[hit_id]
        title, star, _ = loaded.pool[eid]
        ctx.experiences.append(ExperienceSnippet(ref=f"E{index}", id=eid, title=title, star=star))
    return found.mode


def _record(user, loaded: Loaded, mode: str) -> None:
    with owner_scope(user.pk):
        record(
            "ai.generate",
            actor=user,
            subject_id=user.pk,
            target=loaded.answer,
            meta={
                "experiences": len(loaded.ctx.experiences),
                "candidates": len(loaded.pool),
                "retrieval": mode,
                "provider": settings.INTRO_LLM_PROVIDER,
            },
        )


def _save_version(user, answer_id: UUID, text: str, cited: list[str], meta: dict) -> AnswerVersion:
    with owner_scope(user.pk):
        answer = Answer.objects.for_owner(user).get(pk=answer_id)
        return AnswerVersion.objects.create(
            owner=user,
            answer=answer,
            source=AnswerVersion.Source.AI,
            body=text,
            meta={**meta, "cited_experience_ids": cited},
        )


_background: set[asyncio.Task] = set()

GENERATION_DONE = {
    "title": "자기소개서 초안이 준비됐어요",
    "body": "작업실에서 확인하고 적용해 보세요.",
    "url": "/dashboard",
}
GENERATION_FAILED = {
    "title": "초안 생성에 실패했어요",
    "body": "작업실에서 다시 시도해 주세요.",
    "url": "/dashboard",
}


async def _run_generation(
    user, answer_id: UUID, ctx, prepared, provider, out: asyncio.Queue, ticket: Ticket | None = None
) -> None:
    unmasker = StreamingUnmasker(prepared.tokens)
    parts: list[str] = []
    ok = False
    chars_out = 0
    try:
        async for chunk in provider.stream(system=prepared.system, user=prepared.user):
            parts.append(chunk)
            ready = unmasker.feed(chunk)
            if ready:
                await out.put(sse("delta", {"text": ready}))
        rest = unmasker.flush()
        if rest:
            await out.put(sse("delta", {"text": rest}))

        masked, refs = strip_citations("".join(parts))
        text, status, retries = await fit_to_limit(masked, ctx, provider, prepared.tokens)
        ref_map = ctx.ref_to_id()
        cited = [str(ref_map[r]) for r in refs if r in ref_map]
        counts = textrules.count(text, **rule_kwargs(ctx.rule))
        version = await sync_to_async(_save_version)(
            user,
            answer_id,
            text,
            cited,
            {"provider": provider.name, "retries": retries, "counts": counts},
        )
        await out.put(
            sse(
                "done",
                {
                    "version_id": str(version.id),
                    "text": text,
                    "counts": counts,
                    "status": status,
                    "cited_experience_ids": cited,
                },
            )
        )
        ok = True
        chars_out = len(text)
        await notify_owner(user.pk, GENERATION_DONE)
    except Exception:
        logger.exception("AI 생성 실패 answer=%s", answer_id)
        await out.put(sse("error", {"detail": "생성 중 오류가 발생했습니다. 다시 시도해 주세요."}))
        await notify_owner(user.pk, GENERATION_FAILED)
    finally:
        if ticket is not None:
            try:
                route, fallback = route_info(provider)
                await settle(ticket, ok=ok, route=route, fallback=fallback, chars_out=chars_out)
            except Exception:
                logger.exception("AI 사용 기록 정리 실패 answer=%s", answer_id)
        await out.put(None)


@transaction.non_atomic_requests  # 비동기 뷰는 ATOMIC_REQUESTS 대상이 아님 → owner_scope로 직접 관리
@require_POST
async def generate_answer_stream(request, answer_id: UUID):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        body = json.loads(request.body or b"{}")
        experience_ids = [UUID(str(x)) for x in body.get("experience_ids", [])][:MAX_EXPERIENCES]
        tone = str(body.get("tone") or "담백하고 구체적으로, 과장 없이")[:60]
    except (ValueError, TypeError, AttributeError):
        return JsonResponse({"detail": "요청 형식이 올바르지 않습니다."}, status=400)

    try:
        loaded = await sync_to_async(_load_context)(user, answer_id, experience_ids, tone)
    except Answer.DoesNotExist:
        return JsonResponse({"detail": "답변을 찾을 수 없습니다."}, status=404)

    # 요청 형식과 답변을 확인한 뒤에 센다(잘못된 요청은 횟수에서 빠짐).
    ticket = await admit(user.pk, "draft")
    if not ticket.allowed:
        return denied(ticket)

    # 검색(의미 검색을 켜면 임베딩 서버를 부름)은 한도를 확인한 뒤에 한다.
    mode = await sync_to_async(_select)(loaded)
    await sync_to_async(_record)(user, loaded, mode)
    ctx = loaded.ctx

    provider = get_route(ticket.tier)
    prepared = build_prompt(ctx)

    # 생성은 요청(연결)과 분리된 백그라운드 작업으로 돌린다. 화면을 떠나도 끝까지 실행되어
    # 결과가 저장되고, 끝나면 푸시 알림을 보낸다. 연결이 살아 있으면 같은 이벤트를 스트림으로 전달한다.
    queue: asyncio.Queue[str | None] = asyncio.Queue()
    task = asyncio.create_task(_run_generation(user, answer_id, ctx, prepared, provider, queue, ticket))
    _background.add(task)
    task.add_done_callback(_background.discard)

    async def events():
        while (item := await queue.get()) is not None:
            yield item

    response = StreamingHttpResponse(events(), content_type="text/event-stream; charset=utf-8")
    response["Cache-Control"] = "no-cache, no-store"
    response["X-Accel-Buffering"] = "no"  # 프록시 버퍼링 해제
    return response
