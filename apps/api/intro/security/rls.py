"""PostgreSQL 행 수준 보안(Row-Level Security).

애플리케이션 코드에서 `.for_owner(user)`를 빠뜨려도, DB가 다른 사용자의 행을 돌려주지 않게 하는
2차 방어선이다(IDOR/BOLA 방지). 요청마다 트랜잭션 안에서 `app.user_id`를 설정하고,
정책은 `owner_id = app.user_id`인 행만 보이게 한다.

주의
- superuser와 BYPASSRLS 역할은 RLS를 무시한다 → 앱은 일반 역할로 접속해야 한다.
- FORCE를 켜서 테이블 소유자(마이그레이션 계정)에게도 정책이 적용된다.
  데이터 마이그레이션·탈퇴 처리 같은 시스템 작업은 owner_scope(대상 사용자)로 감싸거나
  BYPASSRLS 권한의 별도 유지보수 역할로 실행한다.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from django.db import connection, migrations, transaction


def set_current_owner(user_id: UUID | str | None) -> None:
    """현재 트랜잭션에 소유자 컨텍스트를 설정(트랜잭션 종료 시 자동 해제)."""
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT set_config('app.user_id', %s, true)", ["" if user_id is None else str(user_id)]
        )


def set_staff_scope(scope: str | None) -> None:
    """현재 트랜잭션에 운영자 정책 범위를 설정(트랜잭션 종료 시 자동 해제).

    운영자 정책이 있는 테이블에만 영향을 준다. 관리자 권한을 확인한 뒤에만 호출한다.
    호출 지점은 intro/support/admin.py 하나로 묶는다.
    """
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.staff_scope', %s, true)", ["" if scope is None else scope])


@contextmanager
def owner_scope(user_id: UUID | str) -> Iterator[None]:
    """요청 밖(작업 큐, 스트리밍 뷰 등)에서 소유자 컨텍스트로 DB에 접근할 때 사용."""
    with transaction.atomic():
        set_current_owner(user_id)
        yield


_POLICY = "owner_isolation"


def _forward_sql(table: str) -> list[str]:
    owner_expr = "NULLIF(current_setting('app.user_id', true), '')::uuid"
    return [
        f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY',
        f'ALTER TABLE "{table}" FORCE ROW LEVEL SECURITY',
        f'CREATE POLICY {_POLICY} ON "{table}" '
        f"USING (owner_id = {owner_expr}) WITH CHECK (owner_id = {owner_expr})",
    ]


def _backward_sql(table: str) -> list[str]:
    return [
        f'DROP POLICY IF EXISTS {_POLICY} ON "{table}"',
        f'ALTER TABLE "{table}" NO FORCE ROW LEVEL SECURITY',
        f'ALTER TABLE "{table}" DISABLE ROW LEVEL SECURITY',
    ]


def enable_owner_rls(*tables: str) -> migrations.RunPython:
    """마이그레이션 operation. PostgreSQL에서만 실행되고 SQLite에서는 건너뛴다."""

    def forward(apps, schema_editor):
        if schema_editor.connection.vendor != "postgresql":
            return
        for table in tables:
            for sql in _forward_sql(table):
                schema_editor.execute(sql)

    def backward(apps, schema_editor):
        if schema_editor.connection.vendor != "postgresql":
            return
        for table in tables:
            for sql in _backward_sql(table):
                schema_editor.execute(sql)

    return migrations.RunPython(forward, backward)


_STAFF_SCOPE = re.compile(r"^[a-z][a-z_]{0,30}$")


def _staff_forward_sql(table: str, scope: str) -> list[str]:
    cond = f"current_setting('app.staff_scope', true) = '{scope}'"
    return [
        f'CREATE POLICY staff_{scope}_read ON "{table}" FOR SELECT USING ({cond})',
        f'CREATE POLICY staff_{scope}_answer ON "{table}" FOR UPDATE USING ({cond}) WITH CHECK ({cond})',
    ]


def _staff_backward_sql(table: str, scope: str) -> list[str]:
    return [
        f'DROP POLICY IF EXISTS staff_{scope}_answer ON "{table}"',
        f'DROP POLICY IF EXISTS staff_{scope}_read ON "{table}"',
    ]


def enable_staff_policy(table: str, scope: str) -> migrations.RunPython:
    """운영자 정책 operation. 같은 범위로 SELECT·UPDATE만 허용하고 INSERT·DELETE는 허용하지 않는다.

    `set_staff_scope(scope)`가 설정된 트랜잭션에서만 보인다. PostgreSQL에서만 실행된다.
    """
    if not _STAFF_SCOPE.fullmatch(scope):
        raise ValueError(f"잘못된 운영자 범위: {scope!r}")

    def forward(apps, schema_editor):
        if schema_editor.connection.vendor != "postgresql":
            return
        for sql in _staff_forward_sql(table, scope):
            schema_editor.execute(sql)

    def backward(apps, schema_editor):
        if schema_editor.connection.vendor != "postgresql":
            return
        for sql in _staff_backward_sql(table, scope):
            schema_editor.execute(sql)

    return migrations.RunPython(forward, backward)
