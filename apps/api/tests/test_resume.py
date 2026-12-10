"""이력서 문서 API: 버전 충돌, 봉인, 검증, 격리, 감사, 내보내기, 탈퇴, 번역·초안 마스킹 목록."""

import json

import pytest

from intro.accounts.models import User
from intro.audit.models import AuditEvent
from intro.security.crypto import SealError
from intro.security.rls import owner_scope
from intro.vault.models import ResumeDocument
from intro.vault.resume import birth_variants, full_address, known_pii

URL = "/api/v1/vault/resume/{kind}"
PROFILE_KEYS = [
    "body",
    "name",
    "nameEn",
    "nameEnGiven",
    "nameEnFamily",
    "kana",
    "birthDate",
    "phone",
    "email",
    "postcode",
    "region",
    "city",
    "addressDetail",
    "school",
    "major",
    "motivation",
    "portfolio",
    "project",
    "period",
    "company",
    "role",
    "action",
    "result",
]


def source_doc(**overrides):
    """웹의 serializeRecord와 같은 모양: 평평한 프로필 키 + entries."""
    doc = {key: "" for key in PROFILE_KEYS}
    doc.update(
        name="김지원",
        nameEn="Kim Jiwon",
        birthDate="1999-03-02",
        phone="010-1234-5678",
        email="jiwon@example.com",
        postcode="08826",
        region="서울특별시",
        city="관악구",
        addressDetail="관악로 1",
        company="가온물류",
        role="프론트엔드 인턴",
        action="가상 스크롤을 적용했습니다.",
    )
    doc["entries"] = [
        {
            "id": "career-main",
            "kind": "career",
            "title": "가온물류",
            "role": "프론트엔드 인턴",
            "period": "",
            "action": "가상 스크롤을 적용했습니다.",
            "result": "",
            "links": [{"id": "link-1", "url": "https://example.com/portfolio"}],
        },
        {
            "id": "project-main",
            "kind": "project",
            "title": "",
            "role": "",
            "period": "",
            "action": "",
            "result": "",
            "links": [],
        },
    ]
    doc.update(overrides)
    return doc


def ja_doc():
    """웹의 serializeJapanese 결과 모양: {profile, entries, sources}."""
    return {
        "profile": {
            "body": "フロントエンドエンジニアです。",
            "name": "キム ジウォン",
            "kana": "キム ジウォン",
        },
        "entries": {"career-main": {"title": "ガオン物流", "role": "フロントエンドインターン"}},
        "sources": {"profile.body": "1a2b3c4d", "entry.career-main.title": "0badf00d"},
    }


def put(client, kind, version, data):
    return client.put(
        URL.format(kind=kind),
        data=json.dumps({"version": version, "data": data}),
        content_type="application/json",
    )


def get(client, kind):
    return client.get(URL.format(kind=kind))


def test_requires_login(client, db):
    assert client.get(URL.format(kind="source")).status_code == 401
    assert (
        client.put(URL.format(kind="source"), data="{}", content_type="application/json").status_code == 401
    )


def test_first_read_is_version_zero_without_data(user, client_for):
    res = get(client_for(user), "source")
    assert res.status_code == 200
    assert res.json() == {"kind": "source", "version": 0, "data": None, "updated_at": None}


def test_create_then_update_round_trip(user, client_for):
    c = client_for(user)
    res = put(c, "source", 0, source_doc())
    assert res.status_code == 200, res.content
    assert res.json()["version"] == 1
    res = put(c, "source", 1, source_doc(city="강남구"))
    assert res.json()["version"] == 2
    res = get(c, "source")
    assert res.json()["version"] == 2
    assert res.json()["data"]["city"] == "강남구"
    assert res.json()["data"]["entries"][0]["links"] == [
        {"id": "link-1", "url": "https://example.com/portfolio"}
    ]


def test_three_conflicts_do_not_overwrite(user, client_for):
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "source", 1, source_doc(name="바뀐이름"))
    # 1) 낡은 버전
    res = put(c, "source", 1, source_doc(name="낡은 저장"))
    assert res.status_code == 409 and res.json() == {"detail": "version_conflict"}
    assert get(c, "source").json()["data"]["name"] == "바뀐이름"
    # 2) 문서가 없는데 version 1
    res = put(c, "ja", 1, ja_doc())
    assert res.status_code == 409
    assert get(c, "ja").json()["version"] == 0
    # 3) 문서가 있는데 version 0
    res = put(c, "source", 0, source_doc(name="처음처럼"))
    assert res.status_code == 409
    assert get(c, "source").json()["version"] == 2
    assert get(c, "source").json()["data"]["name"] == "바뀐이름"


def test_address_text_is_not_stored_in_plain(user, client_for):
    put(client_for(user), "source", 0, source_doc())
    with owner_scope(user.pk):
        raw = bytes(ResumeDocument.objects.values_list("data_ct", flat=True).get(kind="source"))
    for secret in ("서울특별시 관악구 관악로 1", "010-1234-5678", "jiwon@example.com", "Kim Jiwon"):
        assert secret.encode() not in raw


def test_unknown_kind_is_not_found(user, client_for):
    c = client_for(user)
    assert get(c, "bank").status_code == 404
    assert put(c, "bank", 0, {}).status_code == 404


BAD_DOCUMENTS = [
    ("source", source_doc(unknownKey="x")),
    ("source", source_doc(body="가" * 20001)),
    ("source", source_doc(birthDate="1999/03/02")),
    ("source", source_doc(birthDate="1899-12-31")),
    ("source", source_doc(entries=[{"id": f"e{i}", "kind": "project"} for i in range(101)])),
    ("source", source_doc(entries=[{"id": "x", "kind": "award"}])),
    ("ja", {"profile": {"foo": "x"}}),
    ("ja", {"sources": {"profile.body": "xyz"}}),
    ("en", {"profile": {"kana": "x"}}),
    ("en", {"profile": {"name": "Jiwon Kim"}}),
]


@pytest.mark.parametrize("kind,data", BAD_DOCUMENTS)
def test_invalid_documents_are_rejected_without_writing(user, client_for, kind, data):
    c = client_for(user)
    res = put(c, kind, 0, data)
    assert res.status_code == 422
    assert "이력서 형식이 올바르지 않아요." in res.json()["detail"]
    assert get(c, kind).json()["version"] == 0


def test_oversized_body_is_413(user, client_for):
    res = put(client_for(user), "source", 0, {"body": "가" * (300 * 1024)})
    assert res.status_code == 413
    assert res.json() == {"detail": "이력서가 너무 커요."}


def test_other_users_documents_are_isolated(user, other_user, client_for):
    put(client_for(user), "source", 0, source_doc())
    intruder = client_for(other_user)
    assert get(intruder, "source").json()["version"] == 0
    assert put(intruder, "source", 0, source_doc(name="남")).status_code == 200
    assert get(client_for(user), "source").json()["data"]["name"] == "김지원"


def test_owner_header_mismatch_is_refused_and_match_passes(user, other_user, client_for):
    c = client_for(user)
    res = c.put(
        URL.format(kind="source"),
        data=json.dumps({"version": 0, "data": source_doc()}),
        content_type="application/json",
        HTTP_X_INTRO_OWNER=str(other_user.pk),
    )
    assert res.status_code == 401 and res.json() == {"detail": "owner_mismatch"}
    assert get(c, "source").json()["version"] == 0
    res = c.put(
        URL.format(kind="source"),
        data=json.dumps({"version": 0, "data": source_doc()}),
        content_type="application/json",
        HTTP_X_INTRO_OWNER=str(user.pk),
    )
    assert res.status_code == 200


def test_audit_records_create_and_throttles_updates_without_body(user, client_for):
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "source", 1, source_doc(name="두번째"))
    put(c, "source", 2, source_doc(name="세번째"))
    events = list(AuditEvent.objects.filter(subject_id=user.pk, action__startswith="vault.resume."))
    assert [e.action for e in events].count("vault.resume.create") == 1
    assert [e.action for e in events].count("vault.resume.update") == 1
    assert all("김지원" not in json.dumps(e.meta, ensure_ascii=False) for e in events)


def test_export_includes_resume_documents(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "ja", 0, ja_doc())
    put(c, "en", 0, {"profile": {"body": "Frontend engineer."}})
    data = c.post("/api/v1/me/export").json()
    assert data["resume"]["name"] == "김지원"
    assert data["resume_ja"]["profile"]["name"] == "キム ジウォン"
    assert data["resume_en"]["profile"]["body"] == "Frontend engineer."


def test_withdrawal_removes_resume_documents(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    user_id = user.pk
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "ja", 0, ja_doc())
    assert c.delete("/api/v1/me").status_code == 204
    assert not User.objects.filter(pk=user_id).exists()
    with owner_scope(user_id):
        assert ResumeDocument.objects.filter(owner_id=user_id).count() == 0


def test_swapped_ciphertext_between_documents_fails_to_open(user, client_for):
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "ja", 0, ja_doc())
    with owner_scope(user.pk):
        source_ct = bytes(ResumeDocument.objects.values_list("data_ct", flat=True).get(kind="source"))
        ResumeDocument.objects.filter(kind="ja").update(data_ct=source_ct)
        ja = ResumeDocument.objects.get(kind="ja")
        ja.__dict__.pop("_sealed_cache", None)
        with pytest.raises(SealError):
            _ = ja.data


def test_english_version_is_saved_separately_and_exported(user, client_for):
    c = client_for(user)
    doc = {
        "profile": {"body": "Frontend engineer.", "school": "Hanbit University"},
        "entries": {"career-main": {"title": "Gaon Logistics"}},
        "sources": {"profile.body": "0123abcd"},
    }
    assert put(c, "en", 0, doc).status_code == 200
    assert get(c, "en").json()["data"]["profile"]["school"] == "Hanbit University"
    assert get(c, "ja").json()["version"] == 0
    with owner_scope(user.pk):
        raw = bytes(ResumeDocument.objects.values_list("data_ct", flat=True).get(kind="en"))
    assert b"Hanbit University" not in raw


def test_split_english_name_is_masked_in_both_orders(user, client_for):
    c = client_for(user)
    put(c, "source", 0, source_doc(nameEn="", nameEnGiven="Jiwon", nameEnFamily="Kim"))
    with owner_scope(user.pk):
        known = known_pii(user)
    assert ("NAME_EN", "Jiwon Kim") in known and ("NAME_EN", "Kim Jiwon") in known
    assert ("NAME_EN", "Jiwon") in known
    assert ("NAME_EN", "Kim") not in known


def test_known_pii_lists_personal_values_for_masking(user, client_for):
    c = client_for(user)
    put(c, "source", 0, source_doc())
    put(c, "ja", 0, ja_doc())
    with owner_scope(user.pk):
        known = known_pii(user)
    labels = {label: value for label, value in known}
    assert ("NAME_EN", "Kim Jiwon") in known
    assert ("EMAIL", "jiwon@example.com") in known
    assert ("PHONE", "010-1234-5678") in known
    assert ("ADDRESS", "서울특별시 관악구 관악로 1") in known
    assert ("BIRTH", "1999.03.02") in known and ("BIRTH", "1999년 3월 2일") in known
    assert ("NAME_KANA", "キム ジウォン") in known
    # 지역·시 단독 값은 넣지 않는다
    assert "서울특별시" not in labels.values()
    assert "관악구" not in labels.values()


def test_address_helpers_follow_web_rules():
    assert (
        full_address({"region": "서울특별시", "city": " 관악구 ", "addressDetail": "", "postcode": "08826"})
        == "서울특별시 관악구"
    )
    assert birth_variants("1999-03-02") == [
        "1999-03-02",
        "1999.03.02",
        "1999/03/02",
        "19990302",
        "1999년 3월 2일",
        "1999年3月2日",
    ]
    assert birth_variants("") == []
