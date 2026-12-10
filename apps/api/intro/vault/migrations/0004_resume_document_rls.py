from django.db import migrations

from intro.security.rls import enable_owner_rls


class Migration(migrations.Migration):
    """PostgreSQL 행 수준 보안: 이력서 문서는 본인 것만 보이고 쓸 수 있다."""

    dependencies = [("vault", "0003_resume_document")]

    operations = [enable_owner_rls("vault_resumedocument")]
