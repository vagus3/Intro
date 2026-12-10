"""AI 요청을 단계(basic·advanced·frontier)별 경로로 보낸다. 앞 경로가 안 되면 다음 경로로 넘어간다.

설정(환경 변수 INTRO_LLM_ROUTES, JSON). 비밀 키는 JSON에 넣지 않고 환경 변수 이름만 적는다.

    {
      "basic":    [{"name": "macmini", "base_url": "http://mac-mini:1234/v1", "model": "gemma-4-26b-a4b",
                    "connect_timeout": 2, "first_token_timeout": 15},
                   {"name": "hosted-mini", "base_url": "https://api.example.com/v1", "model": "small-model",
                    "api_key_env": "INTRO_LLM_KEY_HOSTED"}],
      "advanced": [...],
      "frontier": [...]
    }

- 첫 글자가 나오기 전의 실패(연결 실패, HTTP 오류, 첫 글자 시간 초과, 빈 응답)만 다음 경로로 넘긴다.
  글자가 나오기 시작한 뒤 끊기면 넘기지 않는다(이미 보낸 글을 되돌릴 수 없으므로).
- 실패한 경로는 잠시(cooldown, 기본 60초) 건너뛴다. 맥 미니가 꺼졌을 때 요청마다 연결 시간을
  기다리지 않게 하려는 것이다.
- 단계에 경로가 없으면 아래 단계를 쓴다(frontier → advanced → basic). INTRO_LLM_ROUTES가 비어 있으면
  기존 단일 제공자(INTRO_LLM_PROVIDER)를 그대로 쓴다.
- 사용자에게 보이는 provider 이름은 단계 이름이다. 경로 이름은 사용 기록(UsageEvent.route)에만 남는다.
"""

from __future__ import annotations

import json
import logging
import os
from collections.abc import AsyncIterator
from dataclasses import dataclass
from functools import lru_cache

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ImproperlyConfigured

from .providers import FakeProvider, LLMProvider, OpenAICompatibleProvider, get_provider

logger = logging.getLogger(__name__)
TIERS = ("basic", "advanced", "frontier")
DEFAULT_CONNECT_TIMEOUT = 3.0
DEFAULT_FIRST_TOKEN_TIMEOUT = 30.0
DEFAULT_TIMEOUT = 60.0
DEFAULT_COOLDOWN = 60


class AllRoutesFailed(RuntimeError):
    """이 단계의 모든 경로가 첫 글자를 내지 못했다."""


@dataclass(frozen=True)
class Endpoint:
    name: str
    provider: LLMProvider
    cooldown: int = DEFAULT_COOLDOWN

    @property
    def down_key(self) -> str:
        return f"llm:down:{self.name}"


def _endpoint(tier: str, raw: dict) -> Endpoint:
    name = str(raw.get("name") or "").strip()
    if not name:
        raise ImproperlyConfigured(f"INTRO_LLM_ROUTES.{tier}: 경로마다 name이 필요해요.")
    kind = raw.get("kind", "openai_compatible")
    if kind == "fake":
        provider: LLMProvider = FakeProvider()
    elif kind == "openai_compatible":
        if not raw.get("base_url") or not raw.get("model"):
            raise ImproperlyConfigured(f"INTRO_LLM_ROUTES.{tier}.{name}: base_url과 model이 필요해요.")
        key_env = raw.get("api_key_env")
        if "api_key" in raw:
            raise ImproperlyConfigured(
                f"INTRO_LLM_ROUTES.{tier}.{name}: 키는 api_key_env(환경 변수 이름)로 주세요."
            )
        provider = OpenAICompatibleProvider(
            base_url=str(raw["base_url"]),
            api_key=os.environ.get(key_env) if key_env else None,
            model=str(raw["model"]),
            timeout=float(raw.get("timeout", DEFAULT_TIMEOUT)),
            connect_timeout=float(raw.get("connect_timeout", DEFAULT_CONNECT_TIMEOUT)),
            first_token_timeout=float(raw.get("first_token_timeout", DEFAULT_FIRST_TOKEN_TIMEOUT)),
        )
    else:
        raise ImproperlyConfigured(f"INTRO_LLM_ROUTES.{tier}.{name}: 알 수 없는 kind {kind!r}")
    return Endpoint(name=name[:40], provider=provider, cooldown=int(raw.get("cooldown", DEFAULT_COOLDOWN)))


@lru_cache(maxsize=1)
def routes() -> dict[str, tuple[Endpoint, ...]]:
    raw = (settings.INTRO_LLM_ROUTES or "").strip()
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ImproperlyConfigured("INTRO_LLM_ROUTES가 올바른 JSON이 아니에요.") from exc
    if not isinstance(data, dict) or not set(data) <= set(TIERS):
        raise ImproperlyConfigured(f"INTRO_LLM_ROUTES의 키는 {', '.join(TIERS)} 중에서 고르세요.")
    return {
        tier: tuple(_endpoint(tier, item) for item in data.get(tier) or [])
        for tier in TIERS
        if data.get(tier)
    }


class RoutedProvider:
    """요청 하나에 하나씩 만든다. 끝나면 served(실제로 답한 경로)와 fallback(예비 경로였는지)을 읽는다."""

    def __init__(self, tier: str, endpoints: tuple[Endpoint, ...]) -> None:
        self.name = tier
        self.endpoints = endpoints
        self.served = ""
        self.fallback = False

    async def _available(self) -> list[Endpoint]:
        live = [e for e in self.endpoints if not await cache.aget(e.down_key)]
        return live or list(self.endpoints)  # 모두 쉬는 중이면 그래도 차례로 시도한다

    async def stream(
        self, *, system: str, user: str, max_tokens: int = 1500, temperature: float = 0.7
    ) -> AsyncIterator[str]:
        failures: list[str] = []
        for index, endpoint in enumerate(await self._available()):
            started = False
            try:
                async for chunk in endpoint.provider.stream(
                    system=system, user=user, max_tokens=max_tokens, temperature=temperature
                ):
                    if not started:
                        started = True
                        self.served = endpoint.name
                        self.fallback = index > 0 or bool(failures)
                    yield chunk
            except Exception as exc:
                if started:
                    raise  # 글을 보내기 시작한 뒤에는 다른 경로로 넘기지 않는다
                failures.append(f"{endpoint.name}:{type(exc).__name__}")
                await cache.aset(endpoint.down_key, 1, timeout=endpoint.cooldown)
                logger.warning("AI 경로 실패, 다음 경로로: %s %s", endpoint.name, type(exc).__name__)
                continue
            if started:
                return
            failures.append(f"{endpoint.name}:empty")
        raise AllRoutesFailed(f"{self.name} 경로가 모두 실패했어요: {', '.join(failures)}")


def get_route(tier: str) -> LLMProvider:
    """단계에 맞는 제공자. 경로 설정이 없으면 기존 단일 제공자."""
    table = routes()
    if not table:
        return get_provider()
    order = TIERS[: TIERS.index(tier) + 1][::-1] if tier in TIERS else ("basic",)
    for candidate in order:
        if candidate in table:
            return RoutedProvider(candidate, table[candidate])
    # 낮은 단계 설정이 없으면 가장 가까운 높은 단계를 쓴다(예: basic만 비어 있음)
    for candidate in TIERS:
        if candidate in table:
            return RoutedProvider(candidate, table[candidate])
    return get_provider()


def route_info(provider: LLMProvider) -> tuple[str, bool]:
    """사용 기록용(경로 이름, 예비 경로였는지)."""
    if isinstance(provider, RoutedProvider):
        return provider.served or provider.name, provider.fallback
    return getattr(provider, "name", ""), False
