from django.db import migrations

from intro.security.rls import enable_owner_rls


class Migration(migrations.Migration):
    """PostgreSQL 행 수준 보안: owner_id = app.user_id 인 행만 보이고 쓸 수 있다."""

    dependencies = [("vault", "0001_initial")]

    operations = [enable_owner_rls("vault_profile", "vault_experience")]
