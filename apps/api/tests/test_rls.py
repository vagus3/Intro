"""PostgreSQL 행 수준 보안 검증(SQLite에서는 건너뜀).

실행 예: POSTGRES_DB=intro POSTGRES_USER=intro_app POSTGRES_PASSWORD=... uv run pytest tests/test_rls.py
앱 계정은 superuser가 아니어야 한다(superuser는 RLS를 무시).
"""

import pytest
from django.db import DatabaseError, connection, transaction

from intro.security.rls import owner_scope, set_current_owner
from intro.vault.models import Experience

pytestmark = pytest.mark.skipif(connection.vendor != "postgresql", reason="PostgreSQL 전용(RLS)")


def test_queries_without_owner_filter_still_see_only_own_rows(user, other_user):
    with owner_scope(user.pk):
        Experience(owner=user, title="A", star={}).save()
    with owner_scope(other_user.pk):
        Experience(owner=other_user, title="B", star={}).save()

    with owner_scope(user.pk):
        # .for_owner()를 일부러 빼먹어도 DB가 막는다
        assert [e.title for e in Experience.objects.all()] == ["A"]

    with transaction.atomic():
        set_current_owner(None)
        assert Experience.objects.count() == 0


def test_cannot_write_rows_for_another_owner(user, other_user):
    with pytest.raises(DatabaseError), owner_scope(user.pk):
        Experience(owner=other_user, title="X", star={}).save()


def test_app_role_is_not_superuser(db):
    with connection.cursor() as cursor:
        cursor.execute("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        assert cursor.fetchone() == (False, False)


def test_audit_log_is_append_only_at_db_level(db):
    from intro.audit.models import AuditEvent

    AuditEvent.objects.create(actor_type="system", action="seed")
    for sql in ("UPDATE audit_auditevent SET action = 'tampered'", "DELETE FROM audit_auditevent"):
        with pytest.raises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(sql)
    assert AuditEvent.objects.filter(action="seed").exists()


def test_resume_documents_are_isolated_by_owner(user, other_user):
    from intro.vault.models import ResumeDocument

    with owner_scope(user.pk):
        ResumeDocument(owner=user, kind="source", version=1, data={"name": "김지원"}).save()
    with owner_scope(other_user.pk):
        assert ResumeDocument.objects.count() == 0


def test_bank_documents_are_isolated_by_owner(user, other_user):
    from intro.vault.models import BankDocument

    with owner_scope(user.pk):
        BankDocument(owner=user, kind="items", version=1, data={"items": []}).save()
    with owner_scope(other_user.pk):
        assert BankDocument.objects.count() == 0


def test_support_owner_and_staff_policies(user, other_user):
    from intro.security.rls import set_staff_scope
    from intro.support.models import Inquiry

    with owner_scope(user.pk):
        inquiry = Inquiry.objects.create(
            owner=user, category="account", subject="제목", body="내용입니다 길게"
        )

    # 1) 소유자도 운영자도 아니면 한 행도 보이지 않는다
    with transaction.atomic():
        set_current_owner(None)
        set_staff_scope(None)
        assert Inquiry.objects.count() == 0

    # 2) 운영자 범위에서는 읽고 답변할 수 있다
    with transaction.atomic():
        set_staff_scope("support")
        assert Inquiry.objects.count() == 1
        assert Inquiry.objects.filter(pk=inquiry.pk).update(status="answered", answer="답") == 1
        set_staff_scope(None)

    # 3) 운영자 범위에서 다른 사람 소유로 만들거나 지울 수 없다
    with transaction.atomic():
        set_staff_scope("support")
        with pytest.raises(DatabaseError), transaction.atomic():
            Inquiry.objects.create(owner=other_user, category="account", subject="x", body="위조 내용입니다")
        set_staff_scope(None)
    with transaction.atomic():
        set_staff_scope("support")
        assert Inquiry.objects.filter(pk=inquiry.pk).delete()[0] == 0
        assert Inquiry.objects.filter(pk=inquiry.pk).exists()
        set_staff_scope(None)

    # 4) 끝에 범위를 되돌린다
    with owner_scope(user.pk):
        assert Inquiry.objects.get(pk=inquiry.pk).status == "answered"
