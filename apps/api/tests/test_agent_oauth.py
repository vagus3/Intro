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


# ---- 인가 코드 + 토큰 교환 ----------------------------------------------------------------

import base64  # noqa: E402
import hashlib  # noqa: E402
from datetime import timedelta  # noqa: E402
from urllib.parse import parse_qs, urlsplit  # noqa: E402

from django.utils import timezone  # noqa: E402

from intro.agents.models import AgentToken, OAuthCode  # noqa: E402
from intro.audit.models import AuditEvent  # noqa: E402

VERIFIER = "v" * 50
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
CB = "https://claude.ai/api/mcp/auth_callback"


@pytest.fixture
def allow_reauth(monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)


@pytest.fixture
def app():
    return OAuthClient.objects.create(name="Claude", redirect_uris=[CB])


def authorize(c, app, **over):
    body = {
        "client_id": str(app.pk),
        "redirect_uri": CB,
        "scopes": ["resume:read", "bank:read"],
        "code_challenge": CHALLENGE,
        **over,
    }
    return c.post("/api/v1/oauth/authorize", body, content_type="application/json")


def code_from(res):
    return parse_qs(urlsplit(res.json()["redirect_to"]).query)["code"][0]


def exchange(app, code, **over):
    form = {
        "grant_type": "authorization_code",
        "code": code,
        "client_id": str(app.pk),
        "redirect_uri": CB,
        "code_verifier": VERIFIER,
        **over,
    }
    return Client().post("/api/agent/oauth/token", form)


def test_client_info_requires_exact_registered_redirect(user, client_for, app):
    c = client_for(user)
    ok = c.get("/api/v1/oauth/client", {"client_id": str(app.pk), "redirect_uri": CB})
    assert ok.status_code == 200
    assert ok.json() == {"client_id": str(app.pk), "name": "Claude", "redirect_host": "claude.ai"}
    for bad in (CB + "/", "https://evil.test/cb"):
        assert (
            c.get("/api/v1/oauth/client", {"client_id": str(app.pk), "redirect_uri": bad}).status_code == 404
        )
    assert c.get("/api/v1/oauth/client", {"client_id": "nope", "redirect_uri": CB}).status_code == 404


def test_full_flow_issues_one_hour_token_that_works_on_mcp(user, client_for, app, allow_reauth):
    res = authorize(client_for(user), app)
    assert res.status_code == 200 and res.json()["redirect_to"].startswith(CB + "?code=")
    tok = exchange(app, code_from(res))
    assert tok.status_code == 200
    body = tok.json()
    assert body["token_type"] == "Bearer" and body["expires_in"] == 3600
    assert set(body["scope"].split()) == {"resume:read", "bank:read"}
    assert tok["Cache-Control"] == "no-store"
    row = AgentToken.objects.get(owner=user)
    assert row.client_id == app.pk and row.name == "Claude"
    assert timedelta(minutes=59) < row.expires_at - timezone.now() <= timedelta(hours=1)
    me = Client().post(
        "/api/agent/mcp",
        json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}),
        content_type="application/json",
        HTTP_AUTHORIZATION=f"Bearer {body['access_token']}",
    )
    assert me.status_code == 200
    assert AuditEvent.objects.filter(action="agent.oauth.authorize", subject_id=user.pk).exists()
    assert AuditEvent.objects.filter(action="agent.oauth.token", subject_id=user.pk).exists()


def test_authorize_needs_recent_reauth(user, client_for, app):
    res = authorize(client_for(user), app)
    assert res.status_code == 401 and res.json()["detail"] == "reauthentication_required"
    assert not OAuthCode.objects.exists()


def test_authorize_rejects_unregistered_redirect_and_bad_pkce(user, client_for, app, allow_reauth):
    c = client_for(user)
    assert authorize(c, app, redirect_uri="https://evil.test/cb").status_code == 404
    assert authorize(c, app, code_challenge="short").status_code == 422
    assert authorize(c, app, resource="https://evil.test/mcp").status_code == 422
    assert authorize(c, app, scopes=["drafts:generate"]).status_code == 422
    assert not OAuthCode.objects.exists()


def test_code_is_single_use_and_replay_revokes_the_token(user, client_for, app, allow_reauth):
    code = code_from(authorize(client_for(user), app))
    first = exchange(app, code)
    assert first.status_code == 200
    again = exchange(app, code)
    assert again.status_code == 400 and again.json()["error"] == "invalid_grant"
    assert AgentToken.objects.get(owner=user).revoked_at is not None


@pytest.mark.parametrize(
    "over",
    [
        {"code_verifier": "w" * 50},
        {"redirect_uri": "https://claude.ai/other"},
        {"client_id": "00000000-0000-0000-0000-000000000000"},
        {"resource": "https://evil.test/mcp"},
        {"code_verifier": "short"},
        {"grant_type": "password"},
    ],
)
def test_exchange_rejects_mismatches(user, client_for, app, allow_reauth, over):
    code = code_from(authorize(client_for(user), app))
    res = exchange(app, code, **over)
    assert res.status_code == 400
    assert not AgentToken.objects.exists()
    # 틀린 시도가 코드를 소모하지는 않는다: 올바른 값으로는 아직 교환된다
    assert exchange(app, code).status_code == 200


def test_expired_code_is_rejected(user, client_for, app, allow_reauth):
    code = code_from(authorize(client_for(user), app))
    OAuthCode.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert exchange(app, code).json()["error"] == "invalid_grant"


def test_new_connection_replaces_the_previous_one_for_the_same_app(user, client_for, app, allow_reauth):
    c = client_for(user)
    first = exchange(app, code_from(authorize(c, app))).json()["access_token"]
    second = exchange(app, code_from(authorize(c, app))).json()["access_token"]
    active = AgentToken.objects.filter(owner=user, revoked_at__isnull=True)
    assert active.count() == 1 and tokens_hash(second) == active.get().token_hash
    assert AgentToken.objects.count() == 2 and tokens_hash(first) != active.get().token_hash


def tokens_hash(raw):
    from intro.agents.tokens import hash_token

    return hash_token(raw)


# ---- 갱신 토큰 ------------------------------------------------------------------------------


def connect(user, client_for, app):
    return exchange(app, code_from(authorize(client_for(user), app))).json()


def refresh(app, token, **over):
    return Client().post(
        "/api/agent/oauth/token",
        {"grant_type": "refresh_token", "refresh_token": token, "client_id": str(app.pk), **over},
    )


def test_refresh_rotates_and_replaces_the_access_token(user, client_for, app, allow_reauth):
    first = connect(user, client_for, app)
    assert first["refresh_token"] and first["refresh_token"] != first["access_token"]
    res = refresh(app, first["refresh_token"])
    assert res.status_code == 200
    second = res.json()
    assert (
        second["access_token"] != first["access_token"] and second["refresh_token"] != first["refresh_token"]
    )
    assert set(second["scope"].split()) == set(first["scope"].split())
    active = AgentToken.objects.filter(owner=user, revoked_at__isnull=True)
    assert [tokens_hash(second["access_token"])] == [t.token_hash for t in active]
    assert AuditEvent.objects.filter(action="agent.oauth.refresh", subject_id=user.pk).exists()
    # 이전 접근 토큰은 더 못 쓴다
    old = Client().post(
        "/api/agent/mcp",
        "{}",
        content_type="application/json",
        HTTP_AUTHORIZATION=f"Bearer {first['access_token']}",
    )
    assert old.status_code == 401


def test_reusing_a_refresh_token_revokes_the_whole_connection(user, client_for, app, allow_reauth):
    first = connect(user, client_for, app)
    second = refresh(app, first["refresh_token"]).json()
    replay = refresh(app, first["refresh_token"])
    assert replay.status_code == 400 and replay.json()["error"] == "invalid_grant"
    assert not AgentToken.objects.filter(owner=user, revoked_at__isnull=True).exists()
    assert refresh(app, second["refresh_token"]).status_code == 400


def test_refresh_fails_when_the_user_revoked_the_connection(user, client_for, app, allow_reauth):
    first = connect(user, client_for, app)
    token = AgentToken.objects.get(owner=user)
    assert client_for(user).delete(f"/api/v1/agent-tokens/{token.pk}").status_code == 204
    assert refresh(app, first["refresh_token"]).status_code == 400


def test_refresh_rejects_wrong_client_expired_and_unknown(user, client_for, app, allow_reauth):
    other = OAuthClient.objects.create(name="Other", redirect_uris=[CB])
    first = connect(user, client_for, app)
    assert refresh(other, first["refresh_token"]).status_code == 400
    assert refresh(app, "nope").status_code == 400
    assert refresh(app, "").status_code == 400
    from intro.agents.models import OAuthRefresh

    OAuthRefresh.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert refresh(app, first["refresh_token"]).status_code == 400


def test_token_list_shows_app_name_and_oauth_tokens_do_not_use_the_direct_token_cap(
    user, client_for, app, allow_reauth
):
    connect(user, client_for, app)
    listed = client_for(user).get("/api/v1/agent-tokens").json()
    assert listed[0]["client_name"] == "Claude"
    for i in range(10):
        res = client_for(user).post(
            "/api/v1/agent-tokens",
            {"name": f"t{i}", "scopes": ["resume:read"], "days": 7},
            content_type="application/json",
        )
        assert res.status_code == 201
    assert client_for(user).get("/api/v1/agent-tokens").json()[-1]["client_name"] == "Claude"


def revoke(app, token, **over):
    return Client().post("/api/agent/oauth/revoke", {"token": token, "client_id": str(app.pk), **over})


def test_revoke_endpoint_ends_the_connection_with_either_token(user, client_for, app, allow_reauth):
    first = connect(user, client_for, app)
    assert revoke(app, first["refresh_token"]).status_code == 200
    assert not AgentToken.objects.filter(owner=user, revoked_at__isnull=True).exists()
    assert AuditEvent.objects.filter(action="agent.oauth.revoke", subject_id=user.pk).exists()
    second = connect(user, client_for, app)
    assert revoke(app, second["access_token"]).status_code == 200
    assert not AgentToken.objects.filter(owner=user, revoked_at__isnull=True).exists()


def test_revoke_ignores_other_clients_and_unknown_tokens(user, client_for, app, allow_reauth):
    other = OAuthClient.objects.create(name="Other", redirect_uris=[CB])
    first = connect(user, client_for, app)
    assert revoke(other, first["access_token"]).status_code == 200
    assert revoke(app, "unknown").status_code == 200
    assert AgentToken.objects.filter(owner=user, revoked_at__isnull=True).count() == 1


def test_oauth_end_to_end_like_an_mcp_client(user, client_for, allow_reauth):
    """401 안내 → 메타데이터 → 동적 등록 → 동의 → 코드 교환 → MCP 호출 → 갱신 → 연결 해제."""
    mcp = Client()
    challenge = mcp.post("/api/agent/mcp", "{}", content_type="application/json")["WWW-Authenticate"]
    meta_url = challenge.split('resource_metadata="')[1].rstrip('"')
    path = "/" + meta_url.split("/", 3)[3]
    resource = Client().get(path).json()
    server = Client().get("/.well-known/oauth-authorization-server").json()
    assert resource["authorization_servers"] == [server["issuer"]]

    reg = register(good()).json()
    app = OAuthClient.objects.get(pk=reg["client_id"])
    code = code_from(authorize(client_for(user), app, scopes=["resume:read"], resource=resource["resource"]))
    tok = exchange(app, code, resource=resource["resource"]).json()

    def call(raw):
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        return mcp.post(
            "/api/agent/mcp",
            json.dumps(body),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {raw}",
        )

    names = {t["name"] for t in call(tok["access_token"]).json()["result"]["tools"]}
    assert "get_resume" in names and "update_resume" not in names  # 허락한 범위만 보인다
    renewed = refresh(app, tok["refresh_token"]).json()
    assert call(tok["access_token"]).status_code == 401 and call(renewed["access_token"]).status_code == 200
    assert revoke(app, renewed["refresh_token"]).status_code == 200
    assert call(renewed["access_token"]).status_code == 401
