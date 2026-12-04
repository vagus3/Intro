import json

import pytest
from django.test import Client

from intro.audit.models import AuditEvent
from intro.security.rls import owner_scope
from intro.vault.models import Experience

EXPERIENCE = {
    "kind": "project",
    "title": "캡스톤: 출하 게이트 불량 예측",
    "star": {
        "situation": "불량 판정이 수작업이라 출하가 지연됨",
        "task": "전처리 파이프라인과 예측 모델 담당",
        "action": "결측·이상치 규칙을 정리하고 모델 3종 비교",
        "result": "재현율 0.71 → 0.86",
    },
    "tags": ["문제해결", "데이터"],
}


def post_json(client: Client, url: str, payload: dict, method: str = "post"):
    return getattr(client, method)(url, data=json.dumps(payload), content_type="application/json")


def test_requires_login(db):
    assert Client().get("/api/v1/vault/experiences").status_code == 401


def test_experience_crud_is_encrypted_and_audited(user, client_for):
    c = client_for(user)
    res = post_json(c, "/api/v1/vault/experiences", EXPERIENCE)
    assert res.status_code == 201, res.content
    exp_id = res.json()["id"]

    with owner_scope(user.pk):
        raw = bytes(Experience.objects.values_list("star_ct", flat=True).get(pk=exp_id))
    assert "재현율".encode() not in raw

    items = c.get("/api/v1/vault/experiences").json()
    assert [i["title"] for i in items] == [EXPERIENCE["title"]]

    res = post_json(c, f"/api/v1/vault/experiences/{exp_id}", {"tags": ["협업"]}, method="patch")
    assert res.json()["tags"] == ["협업"]

    events = list(AuditEvent.objects.filter(subject_id=user.pk).values_list("action", flat=True))
    assert "vault.experience.create" in events and "vault.experience.update" in events
    assert all("재현율" not in json.dumps(e.meta, ensure_ascii=False) for e in AuditEvent.objects.all())


def test_cannot_read_or_modify_other_users_data(user, other_user, client_for):
    exp_id = post_json(client_for(user), "/api/v1/vault/experiences", EXPERIENCE).json()["id"]
    intruder = client_for(other_user)
    assert intruder.get(f"/api/v1/vault/experiences/{exp_id}").status_code == 404
    assert intruder.delete(f"/api/v1/vault/experiences/{exp_id}").status_code == 404
    assert intruder.get("/api/v1/vault/experiences").json() == []


def test_posting_answer_flow_with_site_rule(user, client_for):
    c = client_for(user)
    res = post_json(
        c,
        "/api/v1/postings",
        {
            "source": "saramin",
            "company": "한빛테크",
            "role": "프론트엔드 개발자",
            "questions": [
                {
                    "prompt": "지원 동기를 작성해 주세요.",
                    "limit_max": 10,
                    "limit_basis": "with_spaces",
                    "count_rule": {"newline": "crlf"},
                }
            ],
        },
    )
    assert res.status_code == 201, res.content
    posting = res.json()
    answer_id = posting["questions"][0]["answer"]["id"]

    saved = post_json(c, f"/api/v1/answers/{answer_id}", {"body": "가나다\n라마바사"}, method="put")
    body = saved.json()
    assert body["counts"]["chars_with_spaces"] == 9  # 줄바꿈 CRLF = 2자
    assert body["status"]["over"] is False

    detail = c.get(f"/api/v1/postings/{posting['id']}").json()
    assert detail["company"] == "한빛테크"
    assert detail["questions"][0]["answer"]["body"] == "가나다\n라마바사"
    assert len(c.get(f"/api/v1/answers/{answer_id}/versions").json()) == 1
    assert c.get("/api/v1/postings").json()[0]["question_count"] == 1


def test_count_endpoint_reports_implementation(user, client_for):
    res = post_json(
        client_for(user),
        "/api/v1/textrules/count",
        {"text": "가나\n다라", "rule": {"newline": "crlf"}, "limit_max": 5},
    ).json()
    assert res["counts"]["chars_with_spaces"] == 6
    assert res["status"]["over"] is True
    assert res["implementation"] in {"rust", "python"}


def test_sensitive_actions_require_recent_reauthentication(user, client_for):
    c = client_for(user)
    for res in (c.post("/api/v1/me/export"), c.delete("/api/v1/me")):
        assert res.status_code == 401
        assert res.json()["detail"] == "reauthentication_required"


def test_me_reports_security_status(user, client_for):
    me = client_for(user).get("/api/v1/me").json()
    assert me["email"] == user.email
    assert me["security"] == {"passkeys": 0, "totp": False}
    assert me["ai_training_opt_in"] is False


def test_audit_log_is_append_only(user):
    event = AuditEvent.objects.create(actor_type="system", action="test")
    event.action = "tampered"
    with pytest.raises(PermissionError):
        event.save()
    with pytest.raises(PermissionError):
        event.delete()
