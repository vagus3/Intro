"""고객센터 문의 API와 운영자 화면: 검증, 격리, 한도, 감사, 알림, 내보내기·탈퇴, 관리자 권한.

PostgreSQL에서는 owner_scope와 운영자 범위(set_staff_scope)가 실제로 적용된다. SQLite에서는 no-op이다.
"""

import json
import logging

import pytest
from django.contrib.admin.models import LogEntry
from django.core.mail import EmailMessage
from django.test import Client
from django.urls import reverse

from intro.accounts.models import User
from intro.audit.models import AuditEvent
from intro.security.rls import owner_scope, set_current_owner, set_staff_scope
from intro.support.models import Inquiry

URL = "/api/v1/support/inquiries"
SECRET_SUBJECT = "비밀탐색어 제목"
SECRET_BODY = "비밀탐색어 내용이 길게 들어간 문의입니다."


def payload(**overrides):
    base = {"category": "account", "subject": SECRET_SUBJECT, "body": SECRET_BODY, "lang": "ko"}
    base.update(overrides)
    return base


def post(client: Client, data: dict):
    return client.post(URL, data=json.dumps(data), content_type="application/json")


@pytest.fixture
def admin_user(db):
    return User.objects.create_superuser("ops@example.com")


@pytest.fixture
def admin_client(admin_user):
    c = Client()
    c.force_login(admin_user)
    return c


@pytest.fixture
def reset_scopes(db):
    yield
    set_staff_scope(None)
    set_current_owner(None)


def test_requires_login(db):
    assert Client().get(URL).status_code == 401
    assert post(Client(), payload()).status_code == 401
    assert Client().delete(f"{URL}/0193bbbb-0000-7000-8000-000000000000").status_code == 401


def test_round_trip_returns_open_inquiry_without_answer(user, client_for):
    c = client_for(user)
    res = post(c, payload())
    assert res.status_code == 201
    created = res.json()
    assert created["status"] == "open"
    assert created["answer"] == ""
    assert created["answered_at"] is None

    listed = c.get(URL).json()
    assert listed == [created]
    assert c.get(f"{URL}/{created['id']}").json() == created


def test_subject_and_body_are_normalized(user, client_for):
    res = post(
        client_for(user),
        payload(subject="  탈퇴   후\n재가입 ", body="\r\n  첫 줄\r\n둘째 줄 입니다  \r\n"),
    )
    assert res.status_code == 201
    assert res.json()["subject"] == "탈퇴 후 재가입"
    assert res.json()["body"] == "첫 줄\n둘째 줄 입니다"


@pytest.mark.parametrize(
    "overrides",
    [
        {"category": "billing"},
        {"subject": ""},
        {"subject": "   "},
        {"subject": "가" * 101},
        {"body": "가나다라마바사아자"},
        {"body": "가" * 3001},
        {"owner": "00000000-0000-0000-0000-000000000001"},
        {"lang": "fr"},
    ],
)
def test_invalid_input_is_rejected_without_a_row(user, client_for, overrides):
    res = post(client_for(user), payload(**overrides))
    assert res.status_code == 422
    with owner_scope(user.pk):
        assert Inquiry.objects.count() == 0


def test_other_users_inquiries_are_404_and_untouched(user, other_user, client_for):
    created = post(client_for(user), payload()).json()
    intruder = client_for(other_user)
    assert intruder.get(f"{URL}/{created['id']}").status_code == 404
    assert intruder.delete(f"{URL}/{created['id']}").status_code == 404
    assert intruder.get(URL).json() == []
    with owner_scope(user.pk):
        assert Inquiry.objects.filter(pk=created["id"]).exists()


def test_answer_is_hidden_until_status_is_answered(user, client_for):
    c = client_for(user)
    created = post(c, payload()).json()
    with owner_scope(user.pk):
        Inquiry.objects.filter(pk=created["id"]).update(answer="초안")
    assert c.get(f"{URL}/{created['id']}").json()["answer"] == ""

    with owner_scope(user.pk):
        Inquiry.objects.filter(pk=created["id"]).update(status="answered", answer="답")
    assert c.get(f"{URL}/{created['id']}").json()["answer"] == "답"


def test_rate_limit_is_five_per_hour(user, client_for):
    c = client_for(user)
    for _ in range(5):
        assert post(c, payload()).status_code == 201
    assert post(c, payload()).status_code == 429
    with owner_scope(user.pk):
        assert Inquiry.objects.count() == 5


def test_daily_rate_limit_is_twenty(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.support.api.HOURLY_LIMIT", 100)
    c = client_for(user)
    for _ in range(20):
        assert post(c, payload()).status_code == 201
    assert post(c, payload()).status_code == 429


def test_audit_meta_has_no_subject_or_body(user, client_for):
    c = client_for(user)
    created = post(c, payload()).json()
    assert c.delete(f"{URL}/{created['id']}").status_code == 204

    create = AuditEvent.objects.get(action="support.inquiry.create")
    assert create.meta == {"category": "account", "chars": len(SECRET_BODY)}
    assert create.actor_type == AuditEvent.ActorType.USER
    dumped = json.dumps(list(AuditEvent.objects.filter(action__startswith="support.").values()), default=str)
    assert "비밀탐색어" not in dumped
    assert AuditEvent.objects.filter(action="support.inquiry.delete").exists()


def test_new_inquiry_sends_notice_without_content(
    user, client_for, settings, mailoutbox, django_capture_on_commit_callbacks
):
    settings.INTRO_SUPPORT_EMAIL = "ops@example.com"
    with django_capture_on_commit_callbacks(execute=True):
        res = post(client_for(user), payload())
    assert res.status_code == 201
    assert len(mailoutbox) == 1
    mail = mailoutbox[0]
    assert mail.to == ["ops@example.com"]
    assert res.json()["id"] in mail.body
    assert "계정·보안·탈퇴" in mail.body
    assert "비밀탐색어" not in mail.body and "비밀탐색어" not in mail.subject


def test_no_notice_when_setting_is_empty(
    user, client_for, settings, mailoutbox, django_capture_on_commit_callbacks
):
    settings.INTRO_SUPPORT_EMAIL = ""
    with django_capture_on_commit_callbacks(execute=True):
        assert post(client_for(user), payload()).status_code == 201
    assert mailoutbox == []


def test_mail_failure_keeps_the_inquiry_and_logs_no_content(
    user, client_for, settings, monkeypatch, caplog, django_capture_on_commit_callbacks
):
    settings.INTRO_SUPPORT_EMAIL = "ops@example.com"

    def boom(self, *args, **kwargs):
        raise RuntimeError("smtp down 비밀탐색어")

    monkeypatch.setattr(EmailMessage, "send", boom)
    c = client_for(user)
    with caplog.at_level(logging.WARNING), django_capture_on_commit_callbacks(execute=True):
        assert post(c, payload()).status_code == 201
    assert "비밀탐색어" not in caplog.text
    assert "RuntimeError" in caplog.text
    assert len(c.get(URL).json()) == 1


def test_export_includes_inquiries(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    c = client_for(user)
    post(c, payload())
    data = c.post("/api/v1/me/export").json()
    assert data["inquiries"][0]["subject"] == SECRET_SUBJECT
    assert data["inquiries"][0]["answer"] == ""


def test_withdrawal_removes_inquiries(user, client_for, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    user_id = user.pk
    c = client_for(user)
    post(c, payload())
    assert c.delete("/api/v1/me").status_code == 204
    assert not User.objects.filter(pk=user_id).exists()
    with owner_scope(user_id):
        assert Inquiry.objects.count() == 0


def _staff(email, **flags):
    user = User.objects.create_user(email, is_staff=True, **flags)
    c = Client()
    c.force_login(user)
    return c


def test_admin_lists_without_content_and_detail_is_audited(user, client_for, admin_client, reset_scopes):
    created = post(client_for(user), payload()).json()
    set_current_owner(None)

    changelist = admin_client.get(reverse("admin:support_inquiry_changelist"))
    assert changelist.status_code == 200
    assert SECRET_SUBJECT not in changelist.content.decode()

    detail = admin_client.get(reverse("admin:support_inquiry_change", args=[created["id"]]))
    assert detail.status_code == 200
    assert SECRET_BODY in detail.content.decode()
    view = AuditEvent.objects.get(action="support.inquiry.staff_view")
    assert view.actor_type == AuditEvent.ActorType.STAFF
    assert str(view.subject_id) == str(user.pk)


def test_admin_answer_sets_time_and_user_sees_it(user, client_for, admin_client, reset_scopes):
    created = post(client_for(user), payload()).json()
    set_current_owner(None)
    res = admin_client.post(
        reverse("admin:support_inquiry_change", args=[created["id"]]),
        {"status": "answered", "answer": "답", "_save": "Save"},
    )
    assert res.status_code == 302
    answer_event = AuditEvent.objects.get(action="support.inquiry.answer")
    assert answer_event.meta == {"status": "answered", "chars": 1}

    detail = client_for(user).get(f"{URL}/{created['id']}").json()
    assert detail["status"] == "answered"
    assert detail["answer"] == "답"
    assert detail["answered_at"] is not None


def test_admin_blank_answer_keeps_status_open(user, client_for, admin_client, reset_scopes):
    created = post(client_for(user), payload()).json()
    set_current_owner(None)
    res = admin_client.post(
        reverse("admin:support_inquiry_change", args=[created["id"]]),
        {"status": "answered", "answer": "  ", "_save": "Save"},
    )
    assert res.status_code == 200
    assert client_for(user).get(f"{URL}/{created['id']}").json()["status"] == "open"


def test_admin_cannot_add_or_delete(user, client_for, admin_client, reset_scopes):
    created = post(client_for(user), payload()).json()
    set_current_owner(None)
    assert admin_client.get(reverse("admin:support_inquiry_add")).status_code == 403
    assert admin_client.get(reverse("admin:support_inquiry_delete", args=[created["id"]])).status_code == 403


def test_staff_without_support_permission_and_plain_users_are_refused(user, client_for, reset_scopes):
    post(client_for(user), payload())
    set_current_owner(None)
    assert _staff("nobody@example.com").get(reverse("admin:support_inquiry_changelist")).status_code == 403
    assert Client().get(reverse("admin:support_inquiry_changelist")).status_code == 302
    assert client_for(user).get(reverse("admin:support_inquiry_changelist")).status_code == 302


def test_log_entry_shows_no_subject(user, client_for, admin_client, reset_scopes):
    created = post(client_for(user), payload()).json()
    set_current_owner(None)
    admin_client.post(
        reverse("admin:support_inquiry_change", args=[created["id"]]),
        {"status": "answered", "answer": "답", "_save": "Save"},
    )
    entry = LogEntry.objects.get(object_id=created["id"])
    assert entry.object_repr.startswith("문의 ")
    assert SECRET_SUBJECT not in entry.object_repr
