"""경험 보관함 API: 버전 충돌, 봉인, 검증, 격리, 감사, 내보내기, 탈퇴."""

import json

import pytest

from intro.accounts.models import User
from intro.audit.models import AuditEvent
from intro.security.crypto import SealError
from intro.security.rls import owner_scope
from intro.vault.models import BankDocument

ITEMS = "/api/v1/vault/bank/items"
VARIANTS = "/api/v1/vault/bank/variants"


def item(**overrides):
    base = {
        "id": "item:1",
        "kind": "skill",
        "title": "React",
        "detail": "배차 대시보드에 사용",
        "level": "confident",
        "category": "",
        "org": "",
        "period": "",
        "links": [],
        "star": None,
        "tags": ["협업"],
        "updated": "",
    }
    base.update(overrides)
    return base


def variant(**overrides):
    base = {
        "id": "v:1",
        "posting": "hanbit-frontend",
        "company": "한빛테크",
        "role": "프론트엔드 개발자 (신입)",
        "order": ["item:1", "entry:career-main"],
        "body": "",
        "motivation": "",
        "results": {},
        "tips": {"item:1": "접근성 경험을 앞에 두세요."},
        "created": "2026-12-06T00:00:00.000Z",
        "updated": "2026-12-06T00:00:00.000Z",
    }
    base.update(overrides)
    return base


def put(client, url, version, data):
    return client.put(
        url, data=json.dumps({"version": version, "data": data}), content_type="application/json"
    )


def test_requires_login(client, db):
    assert client.get(ITEMS).status_code == 401
    assert client.put(ITEMS, data="{}", content_type="application/json").status_code == 401
    assert client.get(VARIANTS).status_code == 401


def test_first_read_is_version_zero_without_data(user, client_for):
    res = client_for(user).get(ITEMS)
    assert res.status_code == 200
    assert res.json() == {"kind": "items", "version": 0, "data": None, "updated_at": None}


def test_round_trip_and_version_bump(user, client_for):
    c = client_for(user)
    res = put(c, ITEMS, 0, {"items": [item()]})
    assert res.status_code == 200, res.content
    assert res.json()["version"] == 1
    res = put(c, ITEMS, 1, {"items": [item(), item(id="item:2", kind="trait", title="끈기", level="")]})
    assert res.json()["version"] == 2
    body = c.get(ITEMS).json()
    assert body["version"] == 2
    assert [i["id"] for i in body["data"]["items"]] == ["item:1", "item:2"]


def test_stale_version_is_rejected_and_nothing_changes(user, client_for):
    c = client_for(user)
    put(c, ITEMS, 0, {"items": [item()]})
    put(c, ITEMS, 1, {"items": [item(title="바뀜")]})
    res = put(c, ITEMS, 1, {"items": []})
    assert res.status_code == 409
    assert c.get(ITEMS).json()["data"]["items"][0]["title"] == "바뀜"


def test_version_zero_on_existing_row_conflicts(user, client_for):
    c = client_for(user)
    put(c, ITEMS, 0, {"items": [item()]})
    assert put(c, ITEMS, 0, {"items": []}).status_code == 409


def test_stored_value_is_sealed(user, client_for):
    client_for(user)
    put(client_for(user), ITEMS, 0, {"items": [item(detail="한국어 설명 문장")]})
    with owner_scope(user.pk):
        doc = BankDocument.objects.get(owner_id=user.pk, kind="items")
        assert "한국어".encode() not in bytes(doc.data_ct)


@pytest.mark.parametrize(
    "data",
    [
        {"items": [item(), item()]},
        {"items": [item(kind="hobby")]},
        {"items": [item(title="   ")]},
        {"items": [item(links=[{"id": "l1", "url": "ftp://example.com"}])]},
        {"items": [item(id=str(i)) for i in range(201)]},
        {"items": [item(tags=["x" * 21])]},
    ],
)
def test_invalid_items_are_rejected(user, client_for, data):
    res = put(client_for(user), ITEMS, 0, data)
    assert res.status_code in (422, 400), res.content
    assert client_for(user).get(ITEMS).json()["version"] == 0


def test_duplicate_posting_and_order_are_rejected(user, client_for):
    c = client_for(user)
    assert put(c, VARIANTS, 0, {"variants": [variant(), variant(id="v:2")]}).status_code == 422
    assert put(c, VARIANTS, 0, {"variants": [variant(order=["item:1", "item:1"])]}).status_code == 422
    assert put(c, VARIANTS, 0, {"variants": [variant(order=["hobby:1"])]}).status_code == 422


def test_oversized_document_is_rejected(user, client_for):
    big = [item(id=f"item:{i}", detail="가" * 2000) for i in range(200)]
    res = put(client_for(user), ITEMS, 0, {"items": big})
    assert res.status_code == 413


def test_other_user_sees_empty_document(user, other_user, client_for):
    put(client_for(user), ITEMS, 0, {"items": [item()]})
    assert client_for(other_user).get(ITEMS).json() == {
        "kind": "items",
        "version": 0,
        "data": None,
        "updated_at": None,
    }


def test_owner_header_mismatch_is_refused(user, other_user, client_for):
    c = client_for(user)
    res = c.get(ITEMS, HTTP_X_INTRO_OWNER=str(other_user.pk))
    assert res.status_code == 401
    assert res.json()["detail"] == "owner_mismatch"


def test_audit_meta_has_counts_only(user, client_for):
    put(client_for(user), ITEMS, 0, {"items": [item(title="비밀 프로젝트 이름")]})
    events = list(AuditEvent.objects.filter(action="vault.bank.items.save"))
    assert events
    assert events[-1].meta == {"count": 1, "kinds": ["skill"]}
    assert "비밀" not in json.dumps(events[-1].meta, ensure_ascii=False)


def test_audit_is_throttled_per_user_and_kind(user, client_for):
    c = client_for(user)
    put(c, ITEMS, 0, {"items": [item()]})
    put(c, ITEMS, 1, {"items": [item(), item(id="item:2", title="두 번째")]})
    put(c, ITEMS, 2, {"items": [item(), item(id="item:2", title="세 번째")]})
    events = AuditEvent.objects.filter(action="vault.bank.items.save", subject_id=user.pk)
    assert events.count() == 1
    assert c.get(ITEMS).json()["version"] == 3


def test_shred_makes_document_unreadable(user, client_for):
    from intro.security.crypto import vault

    put(client_for(user), ITEMS, 0, {"items": [item()]})
    vault.shred(user.pk)
    with owner_scope(user.pk):
        doc = BankDocument.objects.get(owner_id=user.pk, kind="items")
        with pytest.raises(SealError):
            _ = doc.data


def test_export_includes_bank_documents(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    c = client_for(user)
    put(c, ITEMS, 0, {"items": [item()]})
    put(c, VARIANTS, 0, {"variants": [variant()]})
    joined = {"site": "doda", "state": "joined", "updated": "2026-12-11T04:40:00Z"}
    put(c, "/api/v1/vault/bank/accounts", 0, {"accounts": [joined]})
    data = c.post("/api/v1/me/export").json()
    assert data["bank_items"]["items"][0]["title"] == "React"
    assert data["resume_variants"]["variants"][0]["posting"] == "hanbit-frontend"
    assert data["job_site_accounts"]["accounts"][0]["site"] == "doda"


def test_withdrawal_removes_bank_documents(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    user_id = user.pk
    c = client_for(user)
    put(c, ITEMS, 0, {"items": [item()]})
    assert c.delete("/api/v1/me").status_code == 204
    assert not User.objects.filter(pk=user_id).exists()
    with owner_scope(user_id):
        assert BankDocument.objects.filter(owner_id=user_id).count() == 0


ACCOUNTS = "/api/v1/vault/bank/accounts"


def account(**overrides):
    base = {
        "site": "saramin",
        "state": "joined",
        "session": "",
        "checked": "",
        "updated": "2026-12-11T04:40:00.000Z",
    }
    base.update(overrides)
    return base


def test_accounts_round_trip_keeps_only_status_not_credentials(user, client_for):
    client = client_for(user)
    assert client.get(ACCOUNTS).json() == {"kind": "accounts", "version": 0, "data": None, "updated_at": None}
    linkedin = account(site="linkedin", session="in", checked="2026-12-11T04:41:00Z")
    data = {"accounts": [account(), account(site="doda", state="opened"), linkedin]}
    saved = put(client, ACCOUNTS, 0, data)
    assert saved.status_code == 200 and saved.json()["version"] == 1
    assert client.get(ACCOUNTS).json()["data"] == data
    meta = AuditEvent.objects.get(action="vault.bank.accounts.save").meta
    assert meta == {"count": 3, "joined": 2, "signed_in": 1}  # 사이트 이름은 남기지 않는다


@pytest.mark.parametrize(
    "rows",
    [
        [account(password="secret")],  # 비밀번호·아이디 같은 칸은 받지 않는다
        [account(site="Saramin!")],
        [account(state="logged-in")],
        [account(session="maybe")],
        [account(checked="어제")],
        [account(), account()],  # 같은 사이트 두 번
    ],
)
def test_invalid_accounts_are_rejected(user, client_for, rows):
    assert put(client_for(user), ACCOUNTS, 0, {"accounts": rows}).status_code == 422
