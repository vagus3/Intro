"""에이전트 쓰기: 범위, 버전 충돌, 바꾸기 전 백업, 되돌리기, 한도, MCP 도구."""

import json

import pytest
from django.core.cache import cache
from django.test import Client

from intro.agents import tokens
from intro.agents.models import AgentBackup
from intro.audit.models import AuditEvent
from intro.security.rls import owner_scope
from intro.vault.models import BankDocument, ResumeDocument


@pytest.fixture(autouse=True)
def _setup(monkeypatch):
    cache.clear()
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)


def make_token(owner, *scopes):
    return tokens.issue(owner, name="내 Claude", scopes=list(scopes), days=7)[1]


def put(raw, path, body):
    return Client().put(
        f"/api/agent/v1{path}",
        json.dumps(body),
        content_type="application/json",
        HTTP_AUTHORIZATION=f"Bearer {raw}",
    )


@pytest.fixture
def docs(user):
    with owner_scope(user.pk):
        ResumeDocument(
            owner=user, kind="source", version=3, data={"name": "김지원", "body": "원래 소개"}
        ).save()
        BankDocument(owner=user, kind="items", version=2, data={"items": []}).save()


def backups_of(owner):
    with owner_scope(owner.pk):
        return list(AgentBackup.objects.for_owner(owner).order_by("created_at"))


def test_write_needs_write_scope(user, docs):
    raw = make_token(user, "resume:read", "bank:read")
    assert put(raw, "/resume/source", {"version": 3, "data": {"name": "x"}}).status_code == 403
    assert put(raw, "/bank/items", {"version": 2, "data": {"items": []}}).status_code == 403
    assert backups_of(user) == []


def test_resume_write_saves_new_version_and_backs_up_old_content(user, docs):
    raw = make_token(user, "resume:write")
    res = put(raw, "/resume/source", {"version": 3, "data": {"name": "김지원", "body": "새 소개"}})
    assert res.status_code == 200 and res.json()["version"] == 4
    with owner_scope(user.pk):
        assert ResumeDocument.objects.for_owner(user).get(kind="source").data["body"] == "새 소개"
    [backup] = backups_of(user)
    assert backup.doc_type == "resume:source" and backup.version_before == 3
    assert backup.data["body"] == "원래 소개" and backup.token_name == "내 Claude"
    event = AuditEvent.objects.get(action="agent.write", subject_id=user.pk)
    assert event.meta == {"doc": "resume:source", "version": 4}
    assert "소개" not in json.dumps(event.meta, ensure_ascii=False)


def test_conflict_and_invalid_data_leave_no_backup_and_no_change(user, docs):
    raw = make_token(user, "resume:write")
    assert put(raw, "/resume/source", {"version": 1, "data": {"name": "x"}}).status_code == 409
    assert put(raw, "/resume/source", {"version": 3, "data": {"unknown_key": 1}}).status_code == 422
    assert put(raw, "/resume/zz", {"version": 0, "data": {}}).status_code == 404
    assert backups_of(user) == []
    assert not AuditEvent.objects.filter(action="agent.write").exists()
    with owner_scope(user.pk):
        assert ResumeDocument.objects.for_owner(user).get(kind="source").version == 3


def test_creating_a_missing_document_has_nothing_to_back_up(user, db):
    raw = make_token(user, "resume:write")
    res = put(raw, "/resume/ja", {"version": 0, "data": {"profile": {}, "entries": [], "sources": {}}})
    assert res.status_code in (200, 422)
    assert backups_of(user) == []


def test_bank_write_requires_bank_scope_and_backs_up(user, docs):
    raw = make_token(user, "bank:write")
    assert put(raw, "/resume/source", {"version": 3, "data": {}}).status_code == 403
    res = put(raw, "/bank/items", {"version": 2, "data": {"items": []}})
    assert res.status_code == 200 and res.json()["version"] == 3
    [backup] = backups_of(user)
    assert backup.doc_type == "bank:items" and backup.version_before == 2


def test_only_the_newest_twenty_backups_are_kept(user, docs):
    raw = make_token(user, "resume:write")
    version = 3
    for i in range(23):
        res = put(raw, "/resume/source", {"version": version, "data": {"name": f"n{i}"}})
        assert res.status_code == 200
        version = res.json()["version"]
    assert len(backups_of(user)) == AgentBackup.KEEP


def test_write_rate_limit(user, docs, monkeypatch):
    monkeypatch.setattr("intro.agents.agent_api.WRITE_PER_MINUTE", 2)
    raw = make_token(user, "resume:write")
    codes = [put(raw, "/resume/source", {"version": 1, "data": {}}).status_code for _ in range(3)]
    assert codes == [409, 409, 429]


def test_session_user_lists_and_restores_a_backup(user, other_user, docs, client_for):
    raw = make_token(user, "resume:write")
    put(raw, "/resume/source", {"version": 3, "data": {"name": "김지원", "body": "에이전트가 쓴 글"}})
    c = client_for(user)
    [item] = c.get("/api/v1/agent-backups").json()
    assert item["doc_type"] == "resume:source" and "data" not in item
    assert client_for(other_user).get("/api/v1/agent-backups").json() == []
    assert client_for(other_user).post(f"/api/v1/agent-backups/{item['id']}/restore").status_code == 404

    res = c.post(f"/api/v1/agent-backups/{item['id']}/restore")
    assert res.status_code == 200
    with owner_scope(user.pk):
        doc = ResumeDocument.objects.for_owner(user).get(kind="source")
    assert doc.data["body"] == "원래 소개" and doc.version == 5
    reasons = [b.reason for b in backups_of(user)]
    assert reasons == ["agent", "restore"]  # 되돌리기 전 내용도 남아 다시 되돌릴 수 있다
    assert AuditEvent.objects.filter(action="agent.restore", subject_id=user.pk).count() == 1


def test_restore_needs_recent_authentication(user, docs, client_for, monkeypatch):
    raw = make_token(user, "resume:write")
    put(raw, "/resume/source", {"version": 3, "data": {"name": "x"}})
    monkeypatch.undo()
    [item] = client_for(user).get("/api/v1/agent-backups").json()
    res = client_for(user).post(f"/api/v1/agent-backups/{item['id']}/restore")
    assert res.status_code == 401 and res.json()["detail"] == "reauthentication_required"


def test_write_scopes_can_be_requested_when_issuing_a_token(user, client_for):
    res = client_for(user).post(
        "/api/v1/agent-tokens",
        {"name": "t", "scopes": ["resume:read", "resume:write"], "days": 7},
        content_type="application/json",
    )
    assert res.status_code == 201 and res.json()["scopes"] == ["resume:read", "resume:write"]


# --- MCP ---------------------------------------------------------------------


def rpc(raw, method, params=None):
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return (
        Client()
        .post(
            "/api/agent/mcp",
            json.dumps(body),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {raw}",
        )
        .json()
    )


def test_mcp_write_tools_are_listed_only_with_write_scope_and_marked_destructive(user):
    read = {t["name"] for t in rpc(make_token(user, "resume:read"), "tools/list")["result"]["tools"]}
    assert "update_resume" not in read
    tools = rpc(make_token(user, "resume:write", "bank:write"), "tools/list")["result"]["tools"]
    by = {t["name"]: t for t in tools}
    assert set(by) == {"get_token_info", "update_resume", "update_bank_items", "update_bank_variants"}
    assert by["update_resume"]["annotations"]["destructiveHint"] is True
    assert by["update_resume"]["annotations"]["readOnlyHint"] is False


def test_mcp_update_resume_works_conflicts_and_reports_validation_without_echo(user, docs):
    raw = make_token(user, "resume:write")

    def call(args):
        return rpc(raw, "tools/call", {"name": "update_resume", "arguments": args})["result"]

    ok = call({"kind": "source", "version": 3, "data": {"name": "김지원", "body": "MCP로 쓴 글"}})
    assert ok["isError"] is False and ok["structuredContent"]["version"] == 4
    stale = call({"kind": "source", "version": 3, "data": {"name": "x"}})
    assert stale["isError"] is True and "version_conflict" in stale["content"][0]["text"]
    bad = call({"kind": "source", "data": {"name": "비밀문장"}})
    assert bad["isError"] is True and "version" in bad["content"][0]["text"]
    assert "비밀문장" not in bad["content"][0]["text"]
    assert len(backups_of(user)) == 1


def test_mcp_write_without_scope_is_a_tool_error(user, docs):
    raw = make_token(user, "resume:read")
    res = rpc(
        raw,
        "tools/call",
        {"name": "update_resume", "arguments": {"kind": "source", "version": 3, "data": {}}},
    )
    assert res["result"]["isError"] is True and backups_of(user) == []
