"""이력서 번역 API와 답변 피드백 API.

POST /api/v1/ai/translate
  body: {"target": "ja"|"en", "items": [{"key": "...", "text": "...", "kind": "prose"|"short"}],
         "name": "김지원", "name_target": "キム ジウォン" | "Jiwon Kim"}   (옛 이름 "name_ja"도 받는다)
  200:  {"items": [{"key": "...", "text": "..."}], "missing": ["..."], "provider": "fake"}

POST /api/v1/ai/feedback
  body: {"company": "...", "role": "...", "question": "...", "limit": {"max": 700, "basis": "with_spaces",
         "newline": "lf", "encoding": "utf8"} | null, "keywords": ["..."], "answer": "...",
         "name": "김지원", "lang": "ko"|"en"}
  200:  {"summary": "...", "strengths": ["..."],
         "improvements": [{"issue": "...", "suggestion": "...", "quote": "..." | null}], "provider": "fake"}

POST /api/v1/ai/recommend
  body: {"posting": {"company", "role", "talent": [...], "required": [...],
                     "preferred": [...], "questions": [...]},
         "items": [{"id", "kind", "title", "text", "period", "tags": [...]}], "name": "김지원"}
  200:  {"fit_summary": "...", "per_item": [{"id", "relevance", "how_to_use", "target_question"}],
         "gaps": ["..."], "suggested_order": ["..."], "provider": "fake"}

- 로그인 필요(세션 + CSRF). Ninja가 아닌 일반 Django 비동기 뷰라서 CSRF 미들웨어가 그대로 검사하고,
  LLM 응답을 기다리는 동안 동기 스레드를 잡지 않는다.
- 초안 생성과 같은 한도를 쓴다(intro.billing.gate: 등급 한도 + 시간당 안전 한도).
  쓴 횟수는 UsageEvent로 남는다.
- 답변과 피드백은 저장하지 않는다. 감사 기록에는 글자 수·키워드 수만 남긴다.
"""

from __future__ import annotations

import json
import logging

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.http import require_POST

from intro.audit.service import record
from intro.billing.gate import admit, denied, settle
from intro.security.rls import owner_scope
from intro.vault.resume import known_pii

from .feedback import FeedbackRequest, review_answer
from .recommend import InvalidRecommendation, RecommendationError, parse_request, recommend
from .routing import get_route, route_info
from .translate import TARGETS, TranslationItem, translate_items

logger = logging.getLogger(__name__)


def _known_for(user) -> list[tuple[str, str]]:
    """계정에 저장된 인적 사항을 RLS 컨텍스트 안에서 읽는다(요청 밖 스레드에서도 안전하게)."""
    with owner_scope(user.pk):
        return known_pii(user)


MAX_ITEMS = 60
MAX_ITEM_CHARS = 4000
MAX_TOTAL_CHARS = 20000


class InvalidRequest(ValueError):
    pass


def parse(body: bytes) -> tuple[str, list[TranslationItem], str | None, str | None]:
    try:
        payload = json.loads(body or b"{}")
    except ValueError as exc:
        raise InvalidRequest("요청 형식이 올바르지 않습니다.") from exc
    if not isinstance(payload, dict) or payload.get("target") not in TARGETS:
        raise InvalidRequest("target은 ja(일본어) 또는 en(영어)이어야 합니다.")
    target = payload["target"]
    raw = payload.get("items")
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_ITEMS:
        raise InvalidRequest(f"번역할 항목은 1~{MAX_ITEMS}개여야 합니다.")
    items: list[TranslationItem] = []
    for entry in raw:
        if not isinstance(entry, dict):
            raise InvalidRequest("항목 형식이 올바르지 않습니다.")
        key, text, kind = entry.get("key"), entry.get("text"), entry.get("kind", "prose")
        if not isinstance(key, str) or not 0 < len(key) <= 120 or any(item.key == key for item in items):
            raise InvalidRequest("항목 key가 올바르지 않거나 중복됐습니다.")
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_ITEM_CHARS:
            raise InvalidRequest(f"항목 하나는 1~{MAX_ITEM_CHARS}자여야 합니다.")
        if kind not in ("prose", "short"):
            raise InvalidRequest("kind는 prose 또는 short여야 합니다.")
        items.append(TranslationItem(key=key, text=text, kind=kind))
    if sum(len(item.text) for item in items) > MAX_TOTAL_CHARS:
        raise InvalidRequest(f"한 번에 {MAX_TOTAL_CHARS}자까지 번역할 수 있습니다.")
    names = []
    for field in ("name", "name_target", "name_ja"):
        value = payload.get(field)
        if value is not None and (not isinstance(value, str) or len(value) > 60):
            raise InvalidRequest("이름 형식이 올바르지 않습니다.")
        names.append(value.strip() if isinstance(value, str) and value.strip() else None)
    return target, items, names[0], names[1] or names[2]


@transaction.non_atomic_requests
@require_POST
async def translate_resume(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        target, items, name, name_target = parse(request.body)
    except InvalidRequest as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    ticket = await admit(user.pk, "translate", chars_in=sum(len(item.text) for item in items))
    if not ticket.allowed:
        return denied(ticket)

    provider = get_route(ticket.tier)
    # 본문은 남기지 않고 개수·분량만 기록한다.
    await sync_to_async(record)(
        "ai.translate",
        actor=user,
        subject_id=user.pk,
        meta={
            "target": target,
            "items": len(items),
            "chars": sum(len(item.text) for item in items),
            "provider": settings.INTRO_LLM_PROVIDER,
        },
    )
    try:
        known = await sync_to_async(_known_for)(user)
        translated, missing = await translate_items(
            items, provider, name=name, name_target=name_target, known=known, target=target
        )
    except Exception:
        logger.exception("이력서 번역 실패 user=%s", user.pk)
        await settle(ticket, ok=False, route=route_info(provider)[0])
        return JsonResponse({"detail": "번역 중 오류가 발생했습니다. 다시 시도해 주세요."}, status=502)
    route, fallback = route_info(provider)
    await settle(
        ticket,
        ok=bool(translated),
        route=route,
        fallback=fallback,
        chars_out=sum(len(t) for t in translated.values()),
    )
    return JsonResponse(
        {
            "items": [
                {"key": item.key, "text": translated[item.key]} for item in items if item.key in translated
            ],
            "missing": missing,
            "provider": provider.name,
        }
    )


FEEDBACK_MAX_ANSWER = 5000
FEEDBACK_MAX_QUESTION = 1000
FEEDBACK_MAX_LABEL = 100
FEEDBACK_MAX_KEYWORDS = 15
FEEDBACK_MAX_KEYWORD = 40
FEEDBACK_MAX_LIMIT = 20000
FEEDBACK_MAX_NAME = 60
BASES = ("with_spaces", "without_spaces", "bytes", "words")
NEWLINES = ("lf", "crlf")
ENCODINGS = ("utf8", "cp949", "shift_jis")


def _text(payload: dict, field: str, *, required: bool, limit: int, message: str) -> str:
    value = payload.get(field)
    if value is None or value == "":
        if required:
            raise InvalidRequest(message)
        return ""
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise InvalidRequest(message)
    return value.strip()


def read_feedback_request(body: bytes) -> FeedbackRequest:
    try:
        payload = json.loads(body or b"{}")
    except ValueError as exc:
        raise InvalidRequest("요청 형식이 올바르지 않습니다.") from exc
    if not isinstance(payload, dict):
        raise InvalidRequest("요청 형식이 올바르지 않습니다.")

    company = _text(
        payload, "company", required=True, limit=FEEDBACK_MAX_LABEL, message="회사명은 1~100자여야 합니다."
    )
    role = _text(
        payload, "role", required=False, limit=FEEDBACK_MAX_LABEL, message="직무는 100자 이하여야 합니다."
    )
    question = _text(
        payload, "question", required=True, limit=FEEDBACK_MAX_QUESTION, message="문항은 1~1000자여야 합니다."
    )
    if not company or not question:
        raise InvalidRequest("회사명과 문항을 적어 주세요.")

    answer = payload.get("answer")
    if not isinstance(answer, str) or not answer.strip() or len(answer) > FEEDBACK_MAX_ANSWER:
        raise InvalidRequest("답변은 1~5000자여야 합니다.")

    limit_max, basis, newline, encoding = None, "with_spaces", "lf", "utf8"
    limit = payload.get("limit")
    if limit is not None:
        if not isinstance(limit, dict):
            raise InvalidRequest("분량 제한 형식이 올바르지 않습니다.")
        raw_max = limit.get("max")
        if (
            isinstance(raw_max, bool)
            or not isinstance(raw_max, int)
            or not 1 <= raw_max <= FEEDBACK_MAX_LIMIT
        ):
            raise InvalidRequest("분량 제한 형식이 올바르지 않습니다.")
        basis = limit.get("basis", basis)
        newline = limit.get("newline", newline)
        encoding = limit.get("encoding", encoding)
        if basis not in BASES or newline not in NEWLINES or encoding not in ENCODINGS:
            raise InvalidRequest("분량 제한 형식이 올바르지 않습니다.")
        limit_max = raw_max

    raw_keywords = payload.get("keywords") or []
    if not isinstance(raw_keywords, list) or len(raw_keywords) > FEEDBACK_MAX_KEYWORDS:
        raise InvalidRequest("공고 키워드는 15개까지, 하나에 40자까지입니다.")
    keywords: list[str] = []
    for item in raw_keywords:
        if not isinstance(item, str) or not 1 <= len(item.strip()) <= FEEDBACK_MAX_KEYWORD:
            raise InvalidRequest("공고 키워드는 15개까지, 하나에 40자까지입니다.")
        clean = item.strip()
        if clean not in keywords:
            keywords.append(clean)

    name = _text(
        payload, "name", required=False, limit=FEEDBACK_MAX_NAME, message="이름은 60자 이하여야 합니다."
    )
    lang = payload.get("lang", "ko")
    if lang not in ("ko", "en"):
        raise InvalidRequest("lang은 ko 또는 en이어야 합니다.")

    return FeedbackRequest(
        company=company,
        role=role,
        question=question,
        answer=answer,
        limit_max=limit_max,
        basis=basis,
        newline=newline,
        encoding=encoding,
        keywords=keywords,
        name=name or None,
        lang=lang,
    )


@transaction.non_atomic_requests
@require_POST
async def answer_feedback(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        req = read_feedback_request(request.body)
    except InvalidRequest as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    ticket = await admit(user.pk, "feedback", chars_in=len(req.answer))
    if not ticket.allowed:
        return denied(ticket)

    provider = get_route(ticket.tier)
    # 답변·회사·문항은 남기지 않고 글자 수와 키워드 수만 기록한다.
    await sync_to_async(record)(
        "ai.feedback",
        actor=user,
        subject_id=user.pk,
        meta={
            "chars": len(req.answer),
            "keywords": len(req.keywords),
            "provider": settings.INTRO_LLM_PROVIDER,
        },
    )
    try:
        known = await sync_to_async(_known_for)(user)
        feedback = await review_answer(req, provider, known=known)
    except Exception:
        logger.exception("답변 피드백 실패 user=%s", user.pk)
        await settle(ticket, ok=False, route=route_info(provider)[0])
        return JsonResponse({"detail": "피드백을 만들지 못했습니다. 다시 시도해 주세요."}, status=502)
    if feedback is None:
        logger.warning("답변 피드백 출력을 쓸 수 없음 user=%s", user.pk)
        await settle(ticket, ok=False, route=route_info(provider)[0])
        return JsonResponse({"detail": "피드백을 만들지 못했습니다. 다시 시도해 주세요."}, status=502)
    route, fallback = route_info(provider)
    await settle(
        ticket,
        ok=True,
        route=route,
        fallback=fallback,
        chars_out=len(json.dumps(feedback, ensure_ascii=False)),
    )
    return JsonResponse({**feedback, "provider": provider.name})


@transaction.non_atomic_requests
@require_POST
async def recommend_items(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        inp = parse_request(json.loads(request.body or b"{}"))
    except InvalidRecommendation as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    except ValueError:
        return JsonResponse({"detail": "요청 형식이 올바르지 않습니다."}, status=400)
    ticket = await admit(user.pk, "recommend", chars_in=inp.total_chars())
    if not ticket.allowed:
        return denied(ticket)

    provider = get_route(ticket.tier)
    # 회사명·문항·항목 글은 남기지 않고 개수와 분량만 기록한다.
    await sync_to_async(record)(
        "ai.recommend",
        actor=user,
        subject_id=user.pk,
        meta={
            "items": len(inp.items),
            "kinds": sorted({item.kind for item in inp.items}),
            "questions": len(inp.questions),
            "chars": inp.total_chars(),
            "provider": settings.INTRO_LLM_PROVIDER,
        },
    )
    try:
        known = await sync_to_async(_known_for)(user)
        result = await recommend(inp, provider, known=known)
    except RecommendationError:
        logger.warning("보관함 추천 출력을 쓸 수 없음 user=%s", user.pk)
        await settle(ticket, ok=False, route=route_info(provider)[0])
        return JsonResponse({"detail": "추천을 만들지 못했어요. 다시 시도해 주세요."}, status=502)
    except Exception:
        logger.exception("보관함 추천 실패 user=%s", user.pk)
        await settle(ticket, ok=False, route=route_info(provider)[0])
        return JsonResponse({"detail": "추천을 만들지 못했어요. 다시 시도해 주세요."}, status=502)
    route, fallback = route_info(provider)
    await settle(
        ticket, ok=True, route=route, fallback=fallback, chars_out=len(json.dumps(result, ensure_ascii=False))
    )
    return JsonResponse({**result, "provider": provider.name})
