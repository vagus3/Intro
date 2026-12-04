"""간단한 고정 윈도우 레이트 리밋(캐시 기반).

AI 생성처럼 비용이 드는 작업의 남용·비용 폭주를 막는다.
운영에서는 Redis 캐시를 써야 프로세스 간에 공유된다.
"""

import time

from django.core.cache import cache


def hit(key: str, *, limit: int, window_seconds: int) -> bool:
    """허용되면 True, 한도를 넘으면 False."""
    bucket = int(time.time() // window_seconds)
    cache_key = f"rl:{key}:{bucket}"
    if cache.add(cache_key, 1, timeout=window_seconds):
        return True
    try:
        current = cache.incr(cache_key)
    except ValueError:  # 만료 경합
        cache.set(cache_key, 1, timeout=window_seconds)
        return True
    return current <= limit
