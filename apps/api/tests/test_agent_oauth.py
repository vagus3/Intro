"""OAuth 위임 1단계: 메타데이터, 동적 클라이언트 등록, 401의 resource_metadata."""

import json

import pytest
from django.core.cache import cache
from django.test import Client

from intro.agents.models import OAuthClient

pytestmark = pytest.mark.django_db

REGISTER = "/api/agent/oauth/register"


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def register(body, **extra):
    return Client().post(REGISTER, json.dumps(body), content_type="application/json", **extra)


def good(**over):
    return {"client_name": "Claude", "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"], **over}


def test_authorization_server_metadata():
    res = Client().get("/.well-known/oauth-authorization-server")
    assert res.status_code == 200
    body = res.json()
    assert body["code_challenge_methods_supported"] == ["S256"]
    assert body["token_endpoint_auth_methods_supported"] == ["none"]
    assert body["registration_endpoint"].endswith("/api/agent/oauth/register")
    assert "bank:write" in body["scopes_supported"]
    assert body["issuer"] == body["registration_endpoint"].removesuffix("/api/agent/oauth/register")


def test_protected_resource_metadata():
    for path in (
        "/.well-known/oauth-protected-resource",
        "/.well-known/oauth-protected-resource/api/agent/mcp",
    ):
        body = Client().get(path).json()
        assert body["resource"].endswith("/api/agent/mcp")
        assert body["authorization_servers"] == [body["resource"].removesuffix("/api/agent/mcp")]


@pytest.mark.django_db
def test_register_creates_public_client():
    res = register(good())
    assert res.status_code == 201
    body = res.json()
    assert body["token_endpoint_auth_method"] == "none"
    assert "client_secret" not in body
    client = OAuthClient.objects.get(pk=body["client_id"])
    assert client.name == "Claude"
    assert client.redirect_uris == ["https://claude.ai/api/mcp/auth_callback"]
    assert res["Cache-Control"] == "no-store"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "uri",
    [
        "http://example.com/cb",
        "javascript:alert(1)",
        "https://x.test/cb#frag",
        "https://u:p@x.test/cb",
        "ftp://x.test/cb",
        "/cb",
        3,
    ],
)
def test_register_rejects_bad_redirects(uri):
    res = register(good(redirect_uris=[uri]))
    assert res.status_code == 400
    assert res.json()["error"] == "invalid_redirect_uri"
    assert OAuthClient.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.parametrize(
    "uri", ["http://127.0.0.1:8123/cb", "http://localhost:3000/callback", "http://[::1]:9/cb"]
)
def test_register_allows_loopback_http(uri):
    assert register(good(redirect_uris=[uri])).status_code == 201


@pytest.mark.django_db
@pytest.mark.parametrize(
    "body",
    [
        good(client_name=""),
        good(client_name="x" * 61),
        good(redirect_uris=[]),
        good(redirect_uris=["https://a.test/1"] * 6),
        good(token_endpoint_auth_method="client_secret_basic"),
        good(grant_types=["password"]),
        good(response_types=["token"]),
        ["not", "an", "object"],
    ],
)
def test_register_rejects_bad_metadata(body):
    assert register(body).status_code == 400
    assert OAuthClient.objects.count() == 0


def test_register_rejects_non_json_and_wrong_method():
    assert Client().post(REGISTER, "nope", content_type="application/json").status_code == 400
    assert Client().get(REGISTER).status_code == 405


@pytest.mark.django_db
def test_register_is_rate_limited_per_ip():
    codes = [register(good(), REMOTE_ADDR="203.0.113.9").status_code for _ in range(12)]
    assert codes[:10] == [201] * 10
    assert codes[10:] == [429, 429]
    assert register(good(), REMOTE_ADDR="203.0.113.10").status_code == 201


def test_mcp_401_points_to_resource_metadata():
    res = Client().post("/api/agent/mcp", "{}", content_type="application/json")
    assert res.status_code == 401
    assert 'resource_metadata="' in res["WWW-Authenticate"]
    assert res["WWW-Authenticate"].endswith('/.well-known/oauth-protected-resource"')
