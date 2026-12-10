"""AI 요청 한도(사용자별, 시간당). 초안 생성·이력서 번역·답변 피드백·보관함 추천이 같은 한도를 나눠 쓴다.

운영에서는 Redis 캐시를 써야 프로세스 간에 공유된다(DJANGO_CACHE_BACKEND).
"""

import time
from uuid import UUID

from django.conf import settings
from django.core.cache import cache


async def allow_ai(user_id: UUID) -> bool:
    """허용되면 True, 이번 시간의 한도를 넘었으면 False."""
    window = 3600
    key = f"rl:ai:{user_id}:{int(time.time() // window)}"
    if await cache.aadd(key, 1, timeout=window):
        return True
    try:
        return await cache.aincr(key) <= settings.INTRO_AI_RATE_LIMIT_PER_HOUR
    except ValueError:  # 만료 경합
        return True
