"""경험으로 답변 초안 쓰기(저장하지 않는 스트림, Server-Sent Events).

POST /api/v1/ai/draft
  body: {"posting": {"company", "role", "site", "talent": [...], "required": [...], "preferred": [...]},
         "question": {"prompt", "limit_max", "limit_basis", "rule": {"unit", "newline", "encoding"}},
         "items": [{"id", "title", "situation", "task", "action", "result", "tags"}],   # 후보 1~30개
         "avoid_item_ids": [...], "tone": "...", "name": "김지원"}
  응답 이벤트: delta {"text"} 여러 번
             → done {"text", "counts", "status", "cited_item_ids", "used_item_ids", "evidence",
                     "retrieval", "provider"} | error {"detail"}

- 작업실이 쓰는 경로다. 서버에 공고·답변·경험 카드를 만들지 않고, 요청에 담긴 글로만 초안을 쓴다.
  결과도 저장하지 않는다(적용은 화면에서 사용자가 고른다). 감사 기록에는 개수와 글자 수만 남긴다.
- 이름·연락처 같은 개인정보는 보내기 전에 가리고(저장된 이력서의 인적 사항 + 요청의 name), 결과에서 되돌린다.
- 사용량은 다른 AI 기능과 같은 한도를 쓴다(intro.billing.gate). 경로는 등급 단계로 고른다(intro.ai.routing).
- 화면을 떠나면 생성도 멈춘다(저장할 곳이 없으므로). 서버 공고에 묶인 /answers/{id}/generate와 다르다.
- posting.site(채용 사이트 id)를 보내면 그 사이트의 양식 기준과 문항 유형 안내를 시스템 프롬프트 앞에 붙인다
  (intro.formspec). 사이트를 몰라도 문항 유형 안내는 붙는다.
- 경험 후보는 30개까지 받고, 서버가 문항·인재상·기술에 맞는 경험을 6개까지 골라(intro.ai.retrieval)
  그것만 모델에 보낸다. avoid_item_ids(다른 문항에서 이미 쓴 경험)는 점수를 낮춰
  문항마다 다른 이야기를 쓰게 한다.
  고른 경험과 이유는 done의 used_item_ids·evidence로 돌려준다.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field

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
from intro.formspec.retrieve import match_question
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
from .retrieval import Candidate, Query, Retrieval, get_embedder, retrieve
from .routing import get_route, route_info

logger = logging.getLogger(__name__)

MAX_ITEMS = 6  # 모델에 보내는 경험 수
MAX_CANDIDATES = 30  # 받을 수 있는 후보 수(이 중에서 MAX_ITEMS개를 고른다)
LIST_ITEMS = 12  # 인재상·기술 목록 하나의 최대 개수
LIST_CHARS = 80  # 인재상 문구·기술 이름 하나의 최대 글자 수
TAG_ITEMS = 10  # 경험 하나의 태그 수(검색에만 쓰고 프롬프트에는 넣지 않는다)
TAG_CHARS = 30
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


def _list(value, *, field: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > LIST_ITEMS:
        raise InvalidDraft(f"{field}은(는) {LIST_ITEMS}개 이하의 목록으로 보내 주세요.")
    items = [_text(entry, limit=LIST_CHARS, field=field) for entry in value]
    return list(dict.fromkeys(item for item in items if item))


@dataclass
class DraftRequest:
    """검증한 요청. ctx.experiences는 비어 있고, 검색(select)으로 고른 뒤 채운다."""

    ctx: GenerationContext
    items: dict[str, tuple[str, dict]]  # 항목 id → (제목, 상황·과제·행동·결과)
    query: Query
    avoid: frozenset[str] = field(default_factory=frozenset)
    tags: dict[str, list[str]] = field(default_factory=dict)  # 항목 id → 태그(검색에만 씀)

    def candidates(self) -> list[Candidate]:
        out: list[Candidate] = []
        for item_id, (title, star) in self.items.items():
            parts = [value for value in star.values() if value] + [" ".join(self.tags.get(item_id, []))]
            out.append(Candidate(item_id, title, "\n".join(parts)))
        return out


def parse(body: bytes) -> DraftRequest:
    """잘못된 요청은 InvalidDraft."""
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
    if not isinstance(items, list) or not 1 <= len(items) <= MAX_CANDIDATES:
        raise InvalidDraft(f"경험은 1~{MAX_CANDIDATES}개를 보내 주세요.")
    parsed: dict[str, tuple[str, dict]] = {}
    tags: dict[str, list[str]] = {}
    for item in items:
        if not isinstance(item, dict):
            raise InvalidDraft("경험 형식이 올바르지 않아요.")
        item_id = _text(item.get("id"), limit=120, required=True, field="경험 ID")
        star = {
            key: _text(item.get(key), limit=FIELD_CHARS, field="경험 내용")
            for key in ("situation", "task", "action", "result")
        }
        if not any(star.values()):
            raise InvalidDraft("내용이 없는 경험이 있어요.")
        if item_id in parsed:
            raise InvalidDraft("같은 경험 ID가 두 번 있어요.")
        parsed[item_id] = (_text(item.get("title"), limit=TITLE_CHARS, field="경험 제목"), star)
        raw_tags = item.get("tags") or []
        if not isinstance(raw_tags, list) or len(raw_tags) > TAG_ITEMS:
            raise InvalidDraft(f"태그는 경험마다 {TAG_ITEMS}개 이하로 보내 주세요.")
        tags[item_id] = [_text(tag, limit=TAG_CHARS, field="태그") for tag in raw_tags]
    avoid = payload.get("avoid_item_ids") or []
    if not isinstance(avoid, list) or len(avoid) > MAX_CANDIDATES:
        raise InvalidDraft("피할 경험 목록이 올바르지 않아요.")
    name = _text(payload.get("name"), limit=NAME_CHARS, field="이름") or None
    tone = _text(payload.get("tone"), limit=TONE_CHARS, field="말투") or DEFAULT_TONE
    # 공고의 채용 사이트(원티드·사람인·Greenhouse …). 모르는 값(기업 홈페이지 등)은 사이트 기준 없이 쓴다.
    site_id = posting.get("site") if isinstance(posting.get("site"), str) else None
    talent = _list(posting.get("talent"), field="인재상")
    required = _list(posting.get("required"), field="필수 기술")
    preferred = _list(posting.get("preferred"), field="우대 기술")
    company = _text(posting.get("company"), limit=COMPANY_CHARS, field="회사명")
    role = _text(posting.get("role"), limit=ROLE_CHARS, field="직무")
    types = match_question(prompt, limit=1)
    ctx = GenerationContext(
        question=prompt,
        limit_max=limit_max,
        limit_basis=basis,
        rule=rule,
        company=company,
        role=role,
        experiences=[],
        user_name=name,
        tone=tone,
        knowledge=knowledge_block(site_id if formspec_site(site_id) else None, prompt),
        talent=talent,
        required=required,
        preferred=preferred,
    )
    query = Query(
        question=prompt,
        role=role,
        talent=tuple(talent),
        required=tuple(required),
        preferred=tuple(preferred),
        question_type=types[0].type_id if types else None,
    )
    return DraftRequest(ctx, parsed, query, frozenset(str(x) for x in avoid if isinstance(x, str)), tags)


def select(req: DraftRequest, known: list[tuple[str, str]]) -> tuple[Retrieval, dict[str, str]]:
    """문항에 맞는 경험을 골라 ctx.experiences(E1…)를 채운다. (검색 결과, 근거 번호 → 항목 id)."""
    entities = list(known) + ([("NAME", req.ctx.user_name)] if req.ctx.user_name else [])
    found = retrieve(
        req.query,
        req.candidates(),
        limit=MAX_ITEMS,
        avoid=req.avoid,
        embedder=get_embedder(),
        mask=lambda text: textrules.mask_pii(text, entities)[0],
    )
    refs: dict[str, str] = {}
    snippets: list[ExperienceSnippet] = []
    for index, item_id in enumerate(found.ids, 1):
        title, star = req.items[item_id]
        refs[str(index)] = item_id
        snippets.append(ExperienceSnippet(ref=f"E{index}", id=item_id, title=title, star=star))  # type: ignore[arg-type]
    req.ctx.experiences = snippets
    req.ctx.known_entities = list(known)
    return found, refs


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _known_for(user) -> list[tuple[str, str]]:
    with owner_scope(user.pk):
        return known_pii(user)


def _chars_in(ctx: GenerationContext) -> int:
    """모델에 보내는 글자 수(고른 경험 + 문항 + 공고 정보)."""
    star_chars = sum(len(v) for e in ctx.experiences for v in (e.star or {}).values())
    posting_chars = sum(len(x) for x in (*ctx.talent, *ctx.required, *ctx.preferred))
    return len(ctx.question) + len(ctx.company) + len(ctx.role) + posting_chars + star_chars


def _estimate(req: DraftRequest) -> int:
    """검색 전 예상치: 가장 긴 후보 MAX_ITEMS개를 보낸다고 본다. 끝나면 실제 값으로 고친다(settle)."""
    lengths = sorted((sum(len(v) for v in star.values()) for _, star in req.items.values()), reverse=True)
    return _chars_in(req.ctx) + sum(lengths[:MAX_ITEMS])


@transaction.non_atomic_requests
@require_POST
async def draft_stream(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        req = parse(request.body)
    except InvalidDraft as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    ticket = await admit(user.pk, "draft", chars_in=_estimate(req))
    if not ticket.allowed:
        return denied(ticket)

    known = await sync_to_async(_known_for)(user)
    # 의미 검색을 켜면 임베딩 서버를 부르므로(동기 HTTP) 스레드에서 돌린다. 한도 확인 뒤에 부른다.
    found, refs = await sync_to_async(select)(req, known)
    ctx = req.ctx
    await sync_to_async(record)(
        "ai.draft",
        actor=user,
        subject_id=user.pk,
        meta={
            "items": len(ctx.experiences),
            "candidates": len(req.items),
            "retrieval": found.mode,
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
                    "used_item_ids": found.ids,
                    "evidence": [{"id": hit.id, "reasons": list(hit.reasons)} for hit in found.hits],
                    "retrieval": found.mode,
                    "provider": provider.name,
                },
            )
        except Exception:
            logger.exception("작업실 초안 생성 실패 user=%s", user.pk)
            yield sse("error", {"detail": "초안을 만들지 못했어요. 다시 시도해 주세요."})
        finally:
            route, fallback = route_info(provider)
            await settle(
                ticket, ok=ok, route=route, fallback=fallback, chars_out=chars_out, chars_in=_chars_in(ctx)
            )

    response = StreamingHttpResponse(events(), content_type="text/event-stream; charset=utf-8")
    response["Cache-Control"] = "no-cache, no-store"
    response["X-Accel-Buffering"] = "no"
    return response
