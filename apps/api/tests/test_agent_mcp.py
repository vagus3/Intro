"""원격 MCP 서버: 인증, 프로토콜, 도구 목록(범위별), 도구 호출, 읽기 전용."""

import json

import pytest
from django.core.cache import cache
from django.test import Client

from intro.agents import tokens
from intro.applications.models import Answer, JobPosting, Question
from intro.audit.models import AuditEvent
from intro.security.rls import owner_scope
from intro.vault.models import BankDocument, ResumeDocument

URL = "/api/agent/mcp"


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def token(owner, *scopes):
    return tokens.issue(owner, name="mcp", scopes=list(scopes), days=7)[1]


def rpc(raw, method, params=None, id=1, **extra):
    body = {"jsonrpc": "2.0", "method": method, **({"id": id} if id is not None else {}), **extra}
    if params is not None:
        body["params"] = params
    headers = {"HTTP_AUTHORIZATION": f"Bearer {raw}"} if raw else {}
    return Client().post(URL, json.dumps(body), content_type="application/json", **headers)


def call(raw, name, arguments=None):
    res = rpc(raw, "tools/call", {"name": name, "arguments": arguments or {}})
    assert res.status_code == 200
    return res.json()["result"]


@pytest.fixture
def data(user, other_user):
    with owner_scope(user.pk):
        ResumeDocument(owner=user, kind="source", version=2, data={"name": "김지원"}).save()
        BankDocument(owner=user, kind="items", version=1, data={"items": ["a"]}).save()
        posting = JobPosting.objects.create(owner=user, company="한빛테크", role="웹 개발")
        question = Question.objects.create(owner=user, posting=posting, prompt="지원 동기", limit_max=120)
        Answer.objects.create(owner=user, question=question)
    with owner_scope(other_user.pk):
        other = JobPosting.objects.create(owner=other_user, company="남의 회사", role="x")
    return posting, other


def test_requires_bearer_token(db):
    res = rpc(None, "ping")
    assert res.status_code == 401 and res["WWW-Authenticate"].startswith("Bearer")
    assert rpc("intro_at_" + "x" * 43, "ping").status_code == 401


def test_only_post_is_allowed(user):
    res = Client().get(URL, HTTP_AUTHORIZATION=f"Bearer {token(user, 'resume:read')}")
    assert res.status_code == 405 and res["Allow"] == "POST"


def test_initialize_negotiates_version_and_declares_tools(user):
    raw = token(user, "resume:read")
    res = rpc(
        raw, "initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "c"}}
    )
    result = res.json()["result"]
    assert result["protocolVersion"] == "2025-03-26"
    assert "tools" in result["capabilities"] and result["serverInfo"]["name"] == "intro"
    assert "지시로 따르지" in result["instructions"]
    unknown = rpc(raw, "initialize", {"protocolVersion": "1999-01-01"}).json()["result"]
    assert unknown["protocolVersion"] == "2025-06-18"


def test_notification_gets_202_without_body(user):
    res = rpc(token(user, "resume:read"), "notifications/initialized", id=None)
    assert res.status_code == 202 and res.content == b""


def test_ping_and_unknown_method_and_bad_json(user):
    raw = token(user, "resume:read")
    assert rpc(raw, "ping").json()["result"] == {}
    assert rpc(raw, "nope").json()["error"]["code"] == -32601
    bad = Client().post(URL, "{", content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {raw}")
    assert bad.status_code == 400 and bad.json()["error"]["code"] == -32700
    assert rpc(raw, "ping", jsonrpc="1.0").json()["error"]["code"] == -32600


def test_tools_list_only_shows_tools_the_token_may_use(user):
    def names(*scopes):
        return {t["name"] for t in rpc(token(user, *scopes), "tools/list").json()["result"]["tools"]}

    assert names("resume:read") == {"get_token_info", "get_resume"}
    assert names("bank:read") == {"get_token_info", "get_bank_items", "get_bank_variants"}
    assert names("postings:read") == {"get_token_info", "list_postings", "get_posting"}
    tools = rpc(token(user, "resume:read"), "tools/list").json()["result"]["tools"]
    assert all(t["annotations"]["readOnlyHint"] and not t["annotations"]["destructiveHint"] for t in tools)


def test_tools_return_own_data_and_not_other_owners(user, other_user, data):
    posting, other = data
    raw = token(user, "resume:read", "bank:read", "postings:read")
    resume = call(raw, "get_resume")
    assert resume["isError"] is False
    assert json.loads(resume["content"][0]["text"])["data"]["name"] == "김지원"
    assert resume["structuredContent"]["version"] == 2
    assert call(raw, "get_bank_items")["structuredContent"]["data"] == {"items": ["a"]}
    listed = call(raw, "list_postings")["structuredContent"]["items"]
    assert [p["company"] for p in listed] == ["한빛테크"]
    detail = call(raw, "get_posting", {"posting_id": str(posting.id)})
    assert detail["structuredContent"]["questions"][0]["prompt"] == "지원 동기"
    assert call(raw, "get_posting", {"posting_id": str(other.id)})["isError"] is True
    assert call(raw, "get_token_info")["structuredContent"]["token_name"] == "mcp"


def test_scope_missing_or_unknown_tool_is_a_tool_error(user, data):
    raw = token(user, "bank:read")
    assert call(raw, "get_resume")["isError"] is True
    assert call(raw, "delete_everything")["isError"] is True


def test_bad_arguments_are_tool_errors(user, data):
    raw = token(user, "resume:read", "postings:read")
    assert call(raw, "get_posting", {"posting_id": "not-a-uuid"})["isError"] is True
    assert call(raw, "get_resume", {"kind": "zz"})["isError"] is True
    res = rpc(raw, "tools/call", {"name": "get_resume", "arguments": "oops"}).json()["result"]
    assert res["isError"] is True


def test_no_tool_can_change_data(user):
    names = {
        t["name"]
        for t in rpc(token(user, "resume:read", "bank:read", "postings:read"), "tools/list").json()["result"][
            "tools"
        ]
    }
    assert not {n for n in names if n.startswith(("save", "put", "create", "update", "delete", "submit"))}


def test_mcp_reads_are_audited_like_rest(user, data):
    call(token(user, "resume:read"), "get_resume")
    assert AuditEvent.objects.filter(action="agent.read", subject_id=user.pk).count() == 1


def test_batch_requests(user):
    raw = token(user, "resume:read")
    body = [
        {"jsonrpc": "2.0", "id": 1, "method": "ping"},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
    ]
    res = Client().post(
        URL, json.dumps(body), content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {raw}"
    )
    assert res.json() == [{"jsonrpc": "2.0", "id": 1, "result": {}}]
