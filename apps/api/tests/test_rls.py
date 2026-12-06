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
