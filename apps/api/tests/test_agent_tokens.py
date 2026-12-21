"""에이전트 토큰: 발급·폐기, Bearer 인증, 범위, 만료, 계정 격리, 한도."""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.test import Client
from django.utils import timezone

from intro.agents import tokens
from intro.agents.models import AgentToken
from intro.audit.models import AuditEvent

BODY = {"name": "내 Claude", "scopes": ["resume:read"], "days": 30}


@pytest.fixture(autouse=True)
def _allow_reauth(monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    cache.clear()


def create(client, **over):
    return client.post("/api/v1/agent-tokens", {**BODY, **over}, content_type="application/json")


def bearer(raw):
    return {"HTTP_AUTHORIZATION": f"Bearer {raw}"}


def test_create_returns_raw_token_once_and_stores_only_hash(user, client_for):
    res = create(client_for(user))
    assert res.status_code == 201
    raw = res.json()["token"]
    assert raw.startswith("intro_at_")
    row = AgentToken.objects.get(owner=user)
    assert row.token_hash == tokens.hash_token(raw) and raw not in row.token_hash
    assert row.scopes == ["resume:read"]
    listed = client_for(user).get("/api/v1/agent-tokens").json()
    assert len(listed) == 1 and "token" not in listed[0]
    assert AuditEvent.objects.filter(action="agent.token.create", subject_id=user.pk).exists()


def test_creation_needs_recent_reauthentication(user, client_for, monkeypatch):
    monkeypatch.undo()
    res = create(client_for(user))
    assert res.status_code == 401 and res.json()["detail"] == "reauthentication_required"
    assert not AgentToken.objects.exists()


@pytest.mark.parametrize(
    "over",
    [{"scopes": ["resume:delete"]}, {"scopes": []}, {"days": 91}, {"days": 0}, {"name": ""}, {"extra": 1}],
)
def test_create_rejects_bad_input(user, client_for, over):
    assert create(client_for(user), **over).status_code == 422


def test_login_required_for_management(client, db):
    assert client.get("/api/v1/agent-tokens").status_code == 401


def test_token_works_on_agent_api_only(user, client_for):
    raw = create(client_for(user)).json()["token"]
    c = Client()
    res = c.get("/api/agent/v1/me", **bearer(raw))
    assert res.status_code == 200
    assert res.json()["scopes"] == ["resume:read"] and res.json()["token_name"] == "내 Claude"
    assert AgentToken.objects.get(owner=user).last_used_at is not None
    # 사용자 화면용 API는 토큰을 받지 않는다
    assert c.get("/api/v1/me", **bearer(raw)).status_code == 401
    assert c.get("/api/v1/agent-tokens", **bearer(raw)).status_code == 401


def test_session_cookie_does_not_authenticate_agent_api(user, client_for):
    assert client_for(user).get("/api/agent/v1/me").status_code == 401


@pytest.mark.parametrize(
    "header", [{}, bearer("nope"), bearer("intro_at_" + "x" * 43), {"HTTP_AUTHORIZATION": "Basic abc"}]
)
def test_unknown_or_missing_token_is_401(db, header):
    assert Client().get("/api/agent/v1/me", **header).status_code == 401


def test_revoked_expired_and_inactive_owner_are_rejected(user, client_for):
    c = client_for(user)
    revoked = create(c).json()
    expired = create(c, name="expiring").json()
    inactive = create(c, name="inactive").json()
    assert c.delete(f"/api/v1/agent-tokens/{revoked['id']}").status_code == 204
    assert c.delete(f"/api/v1/agent-tokens/{revoked['id']}").status_code == 204  # 반복해도 같음
    AgentToken.objects.filter(pk=expired["id"]).update(expires_at=timezone.now() - timedelta(seconds=1))
    anon = Client()
    assert anon.get("/api/agent/v1/me", **bearer(revoked["token"])).status_code == 401
    assert anon.get("/api/agent/v1/me", **bearer(expired["token"])).status_code == 401
    assert anon.get("/api/agent/v1/me", **bearer(inactive["token"])).status_code == 200
    user.is_active = False
    user.save()
    assert anon.get("/api/agent/v1/me", **bearer(inactive["token"])).status_code == 401
    assert AuditEvent.objects.filter(action="agent.token.revoke").count() == 1


def test_owner_isolation_for_list_and_revoke(user, other_user, client_for):
    mine = create(client_for(user)).json()
    assert client_for(other_user).get("/api/v1/agent-tokens").json() == []
    assert client_for(other_user).delete(f"/api/v1/agent-tokens/{mine['id']}").status_code == 404
    assert AgentToken.objects.get(pk=mine["id"]).revoked_at is None


def test_at_most_ten_active_tokens(user, client_for):
    c = client_for(user)
    for _ in range(10):
        assert create(c).status_code == 201
    assert create(c).status_code == 409
    first = AgentToken.objects.for_owner(user).last()
    c.delete(f"/api/v1/agent-tokens/{first.pk}")
    assert create(c).status_code == 201


def test_per_token_rate_limit(user, client_for, monkeypatch):
    raw = create(client_for(user)).json()["token"]
    monkeypatch.setattr("intro.agents.auth.PER_MINUTE", 2)
    c = Client()
    codes = [c.get("/api/agent/v1/me", **bearer(raw)).status_code for _ in range(4)]
    assert codes == [200, 200, 429, 429]


def test_scope_check_helper(user):
    from django.http import HttpRequest
    from ninja.errors import HttpError

    from intro.agents.auth import require_scope

    row, _ = tokens.issue(user, name="t", scopes=["bank:read"], days=1)
    request = HttpRequest()
    request.agent_token = row
    require_scope(request, "bank:read")
    with pytest.raises(HttpError) as err:
        require_scope(request, "resume:read")
    assert err.value.status_code == 403
