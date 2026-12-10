from django.db import migrations

from intro.security.rls import enable_owner_rls, enable_staff_policy


class Migration(migrations.Migration):
    """PostgreSQL 행 수준 보안: 본인 문의만 보이고 쓸 수 있다. 운영자 범위(support)는 읽기와 답변만 허용한다."""

    dependencies = [("support", "0001_initial")]

    operations = [
        enable_owner_rls("support_inquiry"),
        enable_staff_policy("support_inquiry", "support"),
    ]
