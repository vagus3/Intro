"""경험으로 답변 초안 쓰기(저장하지 않는 스트림, Server-Sent Events).

POST /api/v1/ai/draft
  body: {"posting": {"company", "role", "site"},
         "question": {"prompt", "limit_max", "limit_basis", "rule": {"unit", "newline", "encoding"}},
         "items": [{"id", "title", "situation", "task", "action", "result"}], "tone": "...", "name": "김지원"}
  응답 이벤트: delta {"text"} 여러 번
             → done {"text", "counts", "status", "cited_item_ids", "provider"} | error {"detail"}

- 작업실이 쓰는 경로다. 서버에 공고·답변·경험 카드를 만들지 않고, 요청에 담긴 글로만 초안을 쓴다.
  결과도 저장하지 않는다(적용은 화면에서 사용자가 고른다). 감사 기록에는 개수와 글자 수만 남긴다.
- 이름·연락처 같은 개인정보는 보내기 전에 가리고(저장된 이력서의 인적 사항 + 요청의 name), 결과에서 되돌린다.
- 사용량은 다른 AI 기능과 같은 한도를 쓴다(intro.billing.gate). 경로는 등급 단계로 고른다(intro.ai.routing).
- 화면을 떠나면 생성도 멈춘다(저장할 곳이 없으므로). 서버 공고에 묶인 /answers/{id}/generate와 다르다.
- posting.site(채용 사이트 id)를 보내면 그 사이트의 양식 기준과 문항 유형 안내를 시스템 프롬프트 앞에 붙인다
  (intro.formspec). 사이트를 몰라도 문항 유형 안내는 붙는다.
"""

from __future__ import annotations

import json
import logging

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import transaction
from django.http import JsonResponse, StreamingHttpResponse
from django.views.decorators.http import require_POST

from intro import textrules
from intro.audit.service import record
from intro.billing.gate import admit, denied, settle
from intro.formspec.context import knowledge_block
from intro.formspec.registry import site as formspec_site
from intro.security.rls import owner_scope
from intro.vault.resume import known_pii

from .pipeline import (
    ExperienceSnippet,
    GenerationContext,
    StreamingUnmasker,
    build_prompt,
    fit_to_limit,
    rule_kwargs,
)
from .prompts import strip_citations
from .routing import get_route, route_info

logger = logging.getLogger(__name__)

MAX_ITEMS = 6
COMPANY_CHARS = ROLE_CHARS = 120
QUESTION_CHARS = 1000
TITLE_CHARS = 120
FIELD_CHARS = 1500  # 상황·과제·행동·결과 각각
TONE_CHARS = 60
NAME_CHARS = 60
MAX_LIMIT = 20000
BASES = ("with_spaces", "without_spaces", "bytes", "words")
UNITS = ("char", "grapheme")
NEWLINES = ("lf", "crlf")
ENCODINGS = ("utf8", "cp949", "shift_jis")
DEFAULT_TONE = "담백하고 구체적으로, 과장 없이"


class InvalidDraft(ValueError):
    pass


def _text(value, *, limit: int, required: bool = False, field: str = "") -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise InvalidDraft(f"{field} 형식이 올바르지 않아요.")
    value = value.strip()
    if required and not value:
        raise InvalidDraft(f"{field}이(가) 비어 있어요.")
    if len(value) > limit:
        raise InvalidDraft(f"{field}은(는) {limit}자 이하로 보내 주세요.")
    return value


def parse(body: bytes) -> tuple[GenerationContext, dict[str, str], str | None]:
    """(생성 문맥, 근거 번호 → 항목 id, 이름). 잘못된 요청은 InvalidDraft."""
    try:
        payload = json.loads(body or b"{}")
    except ValueError as exc:
        raise InvalidDraft("요청 형식이 올바르지 않아요.") from exc
    if not isinstance(payload, dict):
        raise InvalidDraft("요청 형식이 올바르지 않아요.")
    posting = payload.get("posting") if isinstance(payload.get("posting"), dict) else {}
    question = payload.get("question")
    if not isinstance(question, dict):
        raise InvalidDraft("문항이 없어요.")
    prompt = _text(question.get("prompt"), limit=QUESTION_CHARS, required=True, field="문항")
    limit_max = question.get("limit_max")
    if limit_max is not None and (not isinstance(limit_max, int) or not 1 <= limit_max <= MAX_LIMIT):
        raise InvalidDraft(f"분량 제한은 1~{MAX_LIMIT} 사이로 보내 주세요.")
    basis = question.get("limit_basis") or "with_spaces"
    if basis not in BASES:
        raise InvalidDraft("분량 기준이 올바르지 않아요.")
    raw_rule = question.get("rule") if isinstance(question.get("rule"), dict) else {}
    rule = {
        key: value
        for key, value, allowed in (
            ("unit", raw_rule.get("unit"), UNITS),
            ("newline", raw_rule.get("newline"), NEWLINES),
            ("encoding", raw_rule.get("encoding"), ENCODINGS),
        )
        if value in allowed
    }
    items = payload.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= MAX_ITEMS:
        raise InvalidDraft(f"경험은 1~{MAX_ITEMS}개를 보내 주세요.")
    snippets: list[ExperienceSnippet] = []
    refs: dict[str, str] = {}
    for index, item in enumerate(items, 1):
        if not isinstance(item, dict):
            raise InvalidDraft("경험 형식이 올바르지 않아요.")
        item_id = _text(item.get("id"), limit=120, required=True, field="경험 ID")
        star = {
            key: _text(item.get(key), limit=FIELD_CHARS, field="경험 내용")
            for key in ("situation", "task", "action", "result")
        }
        if not any(star.values()):
            raise InvalidDraft("내용이 없는 경험이 있어요.")
        ref = f"E{index}"
        refs[str(index)] = item_id
        title = _text(item.get("title"), limit=TITLE_CHARS, field="경험 제목")
        snippets.append(ExperienceSnippet(ref=ref, id=item_id, title=title, star=star))  # type: ignore[arg-type]
    name = _text(payload.get("name"), limit=NAME_CHARS, field="이름") or None
    tone = _text(payload.get("tone"), limit=TONE_CHARS, field="말투") or DEFAULT_TONE
    # 공고의 채용 사이트(원티드·사람인·Greenhouse …). 모르는 값(기업 홈페이지 등)은 사이트 기준 없이 쓴다.
    site_id = posting.get("site") if isinstance(posting.get("site"), str) else None
    ctx = GenerationContext(
        question=prompt,
        limit_max=limit_max,
        limit_basis=basis,
        rule=rule,
        company=_text(posting.get("company"), limit=COMPANY_CHARS, field="회사명"),
        role=_text(posting.get("role"), limit=ROLE_CHARS, field="직무"),
        experiences=snippets,
        user_name=name,
        tone=tone,
        knowledge=knowledge_block(site_id if formspec_site(site_id) else None, prompt),
    )
    return ctx, refs, name


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _known_for(user) -> list[tuple[str, str]]:
    with owner_scope(user.pk):
        return known_pii(user)


def _chars_in(ctx: GenerationContext) -> int:
    star_chars = sum(len(v) for e in ctx.experiences for v in (e.star or {}).values())
    return len(ctx.question) + len(ctx.company) + len(ctx.role) + star_chars


@transaction.non_atomic_requests
@require_POST
async def draft_stream(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        ctx, refs, _ = parse(request.body)
    except InvalidDraft as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    ticket = await admit(user.pk, "draft", chars_in=_chars_in(ctx))
    if not ticket.allowed:
        return denied(ticket)

    ctx.known_entities = await sync_to_async(_known_for)(user)
    await sync_to_async(record)(
        "ai.draft",
        actor=user,
        subject_id=user.pk,
        meta={
            "items": len(ctx.experiences),
            "chars": _chars_in(ctx),
            "provider": settings.INTRO_LLM_PROVIDER,
        },
    )
    provider = get_route(ticket.tier)
    prepared = build_prompt(ctx)

    async def events():
        unmasker = StreamingUnmasker(prepared.tokens)
        parts: list[str] = []
        ok = False
        chars_out = 0
        try:
            async for chunk in provider.stream(system=prepared.system, user=prepared.user):
                parts.append(chunk)
                ready = unmasker.feed(chunk)
                if ready:
                    yield sse("delta", {"text": ready})
            rest = unmasker.flush()
            if rest:
                yield sse("delta", {"text": rest})
            masked, cited = strip_citations("".join(parts))
            text, status, _ = await fit_to_limit(masked, ctx, provider, prepared.tokens)
            counts = textrules.count(text, **rule_kwargs(ctx.rule))
            ok, chars_out = True, len(text)
            yield sse(
                "done",
                {
                    "text": text,
                    "counts": counts,
                    "status": status,
                    "cited_item_ids": [refs[str(n)] for n in cited if str(n) in refs],
                    "provider": provider.name,
                },
            )
        except Exception:
            logger.exception("작업실 초안 생성 실패 user=%s", user.pk)
            yield sse("error", {"detail": "초안을 만들지 못했어요. 다시 시도해 주세요."})
        finally:
            route, fallback = route_info(provider)
            await settle(ticket, ok=ok, route=route, fallback=fallback, chars_out=chars_out)

    response = StreamingHttpResponse(events(), content_type="text/event-stream; charset=utf-8")
    response["Cache-Control"] = "no-cache, no-store"
    response["X-Accel-Buffering"] = "no"
    return response
