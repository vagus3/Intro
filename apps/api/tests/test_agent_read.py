"""에이전트용 읽기 API: 범위 검사, 소유자 격리, 감사 기록, 명세 사본."""

import json
from pathlib import Path

import pytest
from django.conf import settings
from django.core.cache import cache
from django.test import Client
from ninja.responses import NinjaJSONEncoder

from intro.agents import tokens
from intro.agents.agent_api import agent_api
from intro.applications.models import Answer, JobPosting, Question
from intro.audit.models import AuditEvent
from intro.security.rls import owner_scope
from intro.vault.models import BankDocument, ResumeDocument


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def make_token(owner, *scopes):
    return tokens.issue(owner, name="t", scopes=list(scopes), days=7)[1]


def get(path, raw):
    return Client().get(f"/api/agent/v1{path}", HTTP_AUTHORIZATION=f"Bearer {raw}")


@pytest.fixture
def data(user, other_user):
    with owner_scope(user.pk):
        ResumeDocument(
            owner=user, kind="source", version=3, data={"name": "김지원", "phone": "010-1234-5678"}
        ).save()
        BankDocument(owner=user, kind="items", version=2, data={"items": ["a"]}).save()
        BankDocument(owner=user, kind="variants", version=1, data={"v": 1}).save()
        posting = JobPosting.objects.create(owner=user, company="한빛테크", role="웹 개발")
        question = Question.objects.create(owner=user, posting=posting, prompt="지원 동기", limit_max=120)
        Answer.objects.create(owner=user, question=question)
    with owner_scope(other_user.pk):
        ResumeDocument(owner=other_user, kind="source", version=1, data={"name": "남의 이력서"}).save()
        other = JobPosting.objects.create(owner=other_user, company="남의 회사", role="x")
    return posting, other


def test_resume_needs_scope_and_returns_own_document(user, data):
    ok = get("/resume/source", make_token(user, "resume:read"))
    assert ok.status_code == 200
    assert ok.json()["version"] == 3 and ok.json()["data"]["name"] == "김지원"
    denied = get("/resume/source", make_token(user, "bank:read"))
    assert denied.status_code == 403 and denied.json()["detail"] == "insufficient_scope"


def test_resume_unknown_kind_and_missing_document(user, db):
    raw = make_token(user, "resume:read")
    assert get("/resume/zz", raw).status_code == 404
    empty = get("/resume/ja", raw).json()
    assert empty["version"] == 0 and empty["data"] is None


def test_bank_documents(user, data):
    raw = make_token(user, "bank:read")
    assert get("/bank/items", raw).json()["data"] == {"items": ["a"]}
    assert get("/bank/variants", raw).json()["data"] == {"v": 1}
    assert get("/bank/items", make_token(user, "resume:read")).status_code == 403


def test_postings_list_and_detail_are_scoped_and_isolated(user, data):
    posting, other = data
    raw = make_token(user, "postings:read")
    listed = get("/postings", raw).json()
    assert [p["company"] for p in listed] == ["한빛테크"]
    detail = get(f"/postings/{posting.id}", raw).json()
    assert detail["questions"][0]["prompt"] == "지원 동기"
    assert get(f"/postings/{other.id}", raw).status_code == 404
    assert get("/postings", make_token(user, "resume:read")).status_code == 403


def test_other_owner_resume_is_never_returned(other_user, data):
    raw = make_token(other_user, "resume:read")
    assert get("/resume/source", raw).json()["data"] == {"name": "남의 이력서"}


def test_reads_are_audited_once_per_window(user, data):
    raw = make_token(user, "resume:read")
    for _ in range(3):
        assert get("/resume/source", raw).status_code == 200
    events = AuditEvent.objects.filter(action="agent.read", subject_id=user.pk)
    assert events.count() == 1
    assert events.first().meta == {"scope": "resume:read"}
    assert "김지원" not in json.dumps(events.first().meta, ensure_ascii=False)


def test_forbidden_read_is_not_audited(user, data):
    get("/resume/source", make_token(user, "bank:read"))
    assert not AuditEvent.objects.filter(action="agent.read").exists()


def test_read_only_token_cannot_write(user, data):
    raw = make_token(user, "resume:read", "bank:read", "postings:read")
    c = Client()
    attempts = [
        ("/resume/source", {"version": 3, "data": {}}),
        ("/bank/items", {"version": 2, "data": {"items": []}}),
        ("/bank/variants", {"version": 1, "data": {"variants": []}}),
    ]
    for path, body in attempts:
        res = c.put(
            f"/api/agent/v1{path}",
            json.dumps(body),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {raw}",
        )
        assert res.status_code == 403 and res.json()["detail"] == "insufficient_scope", path
    for method, path in [("post", "/postings"), ("delete", "/me"), ("put", "/postings/x")]:
        res = getattr(c, method)(
            f"/api/agent/v1{path}",
            data="{}",
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {raw}",
        )
        assert res.status_code in (404, 405), (method, path, res.status_code)


def test_docs_are_public_and_only_documents_can_be_written(client, db):
    spec = client.get("/api/agent/v1/openapi.json")
    assert spec.status_code == 200
    paths = spec.json()["paths"]
    assert {m for p, item in paths.items() for m in item if m != "get"} == {"put"}
    assert {path.removeprefix("/api/agent/v1") for path in paths} == {
        "/me",
        "/resume/{kind}",
        "/bank/items",
        "/bank/variants",
        "/postings",
        "/postings/{posting_id}",
    }
    assert client.get("/api/agent/v1/docs").status_code == 200


SCHEMA_FILE = Path(settings.BASE_DIR).parents[1] / "docs" / "api" / "agent-openapi.json"
REGENERATE = (
    "cd apps/api && uv run --env-file .env python manage.py export_openapi_schema "
    "--api intro.agents.agent_api.agent_api --output ../../docs/api/agent-openapi.json --indent 2 --sorted"
)


def test_checked_in_agent_schema_matches_generated_schema():
    generated = json.loads(json.dumps(agent_api.get_openapi_schema(), cls=NinjaJSONEncoder))
    stored = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
    assert stored == generated, (
        f"docs/api/agent-openapi.json이 현재 명세와 다릅니다. 다시 만드세요: {REGENERATE}"
    )
