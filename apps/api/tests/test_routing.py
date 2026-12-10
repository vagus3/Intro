"""단계별 AI 경로: 예비 경로로 넘기기, 첫 글자 시간 제한, 쉬는 경로 건너뛰기, 단계 고르기."""

import asyncio
import json

import httpx
import pytest
from django.core.cache import cache

from intro.ai import routing
from intro.ai.providers import FirstTokenTimeout, OpenAICompatibleProvider, complete
from intro.ai.routing import AllRoutesFailed, Endpoint, RoutedProvider, get_route, route_info


def sse(*parts: str) -> bytes:
    lines = [f"data: {json.dumps({'choices': [{'delta': {'content': p}}]})}\n\n" for p in parts]
    return ("".join(lines) + "data: [DONE]\n\n").encode()


def provider(handler, **kwargs) -> OpenAICompatibleProvider:
    return OpenAICompatibleProvider(
        base_url="http://llm.test/v1",
        api_key=None,
        model="m",
        transport=httpx.MockTransport(handler),
        **kwargs,
    )


def ok(*parts):
    return provider(lambda request: httpx.Response(200, content=sse(*parts)))


def broken():
    def handler(request):
        raise httpx.ConnectError("down", request=request)

    return provider(handler)


def run(coro):
    return asyncio.run(coro)


@pytest.fixture(autouse=True)
def _clean():
    cache.clear()
    routing.routes.cache_clear()
    yield
    routing.routes.cache_clear()


def test_falls_back_when_the_first_route_cannot_connect():
    routed = RoutedProvider(
        "basic", (Endpoint("macmini", broken()), Endpoint("hosted", ok("안녕", "하세요")))
    )
    assert run(complete(routed, system="s", user="u")) == "안녕하세요"
    assert route_info(routed) == ("hosted", True)
    assert cache.get("llm:down:macmini")  # 잠시 건너뛴다


def test_cooling_route_is_skipped_on_the_next_request():
    calls = []

    def counting(request):
        calls.append(request.url.host)
        raise httpx.ConnectError("down", request=request)

    endpoints = (Endpoint("macmini", provider(counting)), Endpoint("hosted", ok("다음")))
    run(complete(RoutedProvider("basic", endpoints), system="s", user="u"))
    second = RoutedProvider("basic", endpoints)
    run(complete(second, system="s", user="u"))
    assert len(calls) == 1 and route_info(second) == ("hosted", False)


def test_slow_first_token_moves_to_the_next_route():
    async def slow(request):
        await asyncio.sleep(1)
        return httpx.Response(200, content=sse("늦음"))

    slow_provider = provider(slow, first_token_timeout=0.05)
    routed = RoutedProvider("advanced", (Endpoint("macmini", slow_provider), Endpoint("hosted", ok("빠름"))))
    assert run(complete(routed, system="s", user="u")) == "빠름"

    with pytest.raises(FirstTokenTimeout):
        run(complete(slow_provider, system="s", user="u"))


def test_http_error_and_empty_answer_also_fall_back():
    failing = provider(lambda request: httpx.Response(503, json={"error": "busy"}))
    empty = provider(lambda request: httpx.Response(200, content=b"data: [DONE]\n\n"))
    routed = RoutedProvider("basic", (Endpoint("a", failing), Endpoint("b", empty), Endpoint("c", ok("끝"))))
    assert run(complete(routed, system="s", user="u")) == "끝"
    assert route_info(routed) == ("c", True)


def test_no_fallback_after_text_started():
    class Breaks:
        name = "breaks"

        async def stream(self, **kwargs):
            yield "반쯤 "
            raise httpx.ReadError("cut")

    routed = RoutedProvider("basic", (Endpoint("a", Breaks()), Endpoint("b", ok("다른 답"))))
    with pytest.raises(httpx.ReadError):
        run(complete(routed, system="s", user="u"))
    assert route_info(routed) == ("a", False)


def test_all_routes_failing_raises():
    routed = RoutedProvider("basic", (Endpoint("a", broken()), Endpoint("b", broken())))
    with pytest.raises(AllRoutesFailed):
        run(complete(routed, system="s", user="u"))


def test_routes_come_from_settings_and_fall_to_a_lower_tier(settings, monkeypatch):
    monkeypatch.setenv("INTRO_LLM_KEY_HOSTED", "sk-test-not-real")
    settings.INTRO_LLM_ROUTES = json.dumps(
        {
            "basic": [
                {"name": "macmini", "base_url": "http://mac:1234/v1", "model": "gemma", "connect_timeout": 2}
            ],
            "advanced": [
                {"name": "macmini-big", "base_url": "http://mac:1234/v1", "model": "big"},
                {
                    "name": "hosted",
                    "base_url": "https://api.test/v1",
                    "model": "x",
                    "api_key_env": "INTRO_LLM_KEY_HOSTED",
                },
            ],
        }
    )
    frontier = get_route("frontier")  # frontier 설정이 없으면 advanced
    assert isinstance(frontier, RoutedProvider) and frontier.name == "advanced"
    assert [e.name for e in frontier.endpoints] == ["macmini-big", "hosted"]
    assert frontier.endpoints[1].provider.api_key == "sk-test-not-real"
    basic = get_route("basic")
    assert basic.name == "basic" and basic.endpoints[0].provider.connect_timeout == 2


def test_secret_keys_are_not_allowed_inline(settings):
    from django.core.exceptions import ImproperlyConfigured

    settings.INTRO_LLM_ROUTES = json.dumps(
        {"basic": [{"name": "x", "base_url": "https://api.test/v1", "model": "m", "api_key": "sk-inline"}]}
    )
    with pytest.raises(ImproperlyConfigured):
        get_route("basic")


def test_without_routes_the_single_provider_is_used(settings):
    settings.INTRO_LLM_ROUTES = ""
    from intro.ai.providers import get_provider

    assert get_route("frontier") is get_provider()


def _translate(client):
    return client.post(
        "/api/v1/ai/translate",
        data=json.dumps({"target": "ja", "items": [{"key": "k0", "text": "하나", "kind": "prose"}]}),
        content_type="application/json",
    )


def test_ai_requests_use_the_route_of_the_members_plan(user, other_user, client_for, settings):
    from datetime import timedelta

    from django.utils import timezone

    from intro.billing import gateway
    from intro.billing.models import Subscription, UsageEvent
    from intro.security.rls import owner_scope

    gateway.get_gateway.cache_clear()
    settings.INTRO_BILLING_PROVIDER = "fake"
    settings.INTRO_LLM_ROUTES = json.dumps(
        {
            "basic": [{"name": "local-basic", "kind": "fake"}],
            "advanced": [{"name": "local-adv", "kind": "fake"}],
        }
    )
    now = timezone.now()
    with owner_scope(other_user.pk):
        Subscription.objects.create(
            owner=other_user,
            plan="lite",
            status="active",
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
        )

    free = _translate(client_for(user))
    lite = _translate(client_for(other_user))
    assert free.status_code == 200 and lite.status_code == 200
    assert (
        free.json()["provider"] == "basic" and lite.json()["provider"] == "advanced"
    )  # 모델·경로 이름은 숨김
    with owner_scope(user.pk):
        assert list(UsageEvent.objects.filter(owner=user).values_list("tier", "route", "status")) == [
            ("basic", "local-basic", "ok")
        ]
    with owner_scope(other_user.pk):
        assert list(UsageEvent.objects.filter(owner=other_user).values_list("tier", "route")) == [
            ("advanced", "local-adv")
        ]
    gateway.get_gateway.cache_clear()
