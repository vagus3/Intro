"""이력서 번역 API.

POST /api/v1/ai/translate
  body: {"target": "ja", "items": [{"key": "...", "text": "...", "kind": "prose"|"short"}],
         "name": "김지원", "name_ja": "キム ジウォン"}
  200:  {"items": [{"key": "...", "text": "..."}], "missing": ["..."], "provider": "fake"}

- 로그인 필요(세션 + CSRF). Ninja가 아닌 일반 Django 비동기 뷰라서 CSRF 미들웨어가 그대로 검사하고,
  LLM 응답을 기다리는 동안 동기 스레드를 잡지 않는다.
- 초안 생성과 같은 시간당 한도(INTRO_AI_RATE_LIMIT_PER_HOUR)를 쓴다.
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
from intro.security.rls import owner_scope
from intro.vault.resume import known_pii

from .providers import get_provider
from .quota import allow_ai
from .translate import TranslationItem, translate_items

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


def parse(body: bytes) -> tuple[list[TranslationItem], str | None, str | None]:
    try:
        payload = json.loads(body or b"{}")
    except ValueError as exc:
        raise InvalidRequest("요청 형식이 올바르지 않습니다.") from exc
    if not isinstance(payload, dict) or payload.get("target") != "ja":
        raise InvalidRequest("지금은 일본어(ja) 번역만 지원합니다.")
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
    for field in ("name", "name_ja"):
        value = payload.get(field)
        if value is not None and (not isinstance(value, str) or len(value) > 60):
            raise InvalidRequest("이름 형식이 올바르지 않습니다.")
        names.append(value.strip() if isinstance(value, str) and value.strip() else None)
    return items, names[0], names[1]


@transaction.non_atomic_requests
@require_POST
async def translate_resume(request):
    user = await request.auser()
    if not user.is_authenticated:
        return JsonResponse({"detail": "로그인이 필요합니다."}, status=401)
    try:
        items, name, name_ja = parse(request.body)
    except InvalidRequest as exc:
        return JsonResponse({"detail": str(exc)}, status=400)
    if not await allow_ai(user.pk):
        return JsonResponse({"detail": "AI 요청이 너무 많습니다. 잠시 후 다시 시도하세요."}, status=429)

    provider = get_provider()
    # 본문은 남기지 않고 개수·분량만 기록한다.
    await sync_to_async(record)(
        "ai.translate",
        actor=user,
        subject_id=user.pk,
        meta={
            "target": "ja",
            "items": len(items),
            "chars": sum(len(item.text) for item in items),
            "provider": settings.INTRO_LLM_PROVIDER,
        },
    )
    try:
        known = await sync_to_async(_known_for)(user)
        translated, missing = await translate_items(items, provider, name=name, name_ja=name_ja, known=known)
    except Exception:
        logger.exception("이력서 번역 실패 user=%s", user.pk)
        return JsonResponse({"detail": "번역 중 오류가 발생했습니다. 다시 시도해 주세요."}, status=502)
    return JsonResponse(
        {
            "items": [
                {"key": item.key, "text": translated[item.key]} for item in items if item.key in translated
            ],
            "missing": missing,
            "provider": provider.name,
        }
    )
