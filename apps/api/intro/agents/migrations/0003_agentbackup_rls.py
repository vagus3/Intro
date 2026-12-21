from django.db import migrations

from intro.security.rls import enable_owner_rls


class Migration(migrations.Migration):
    """PostgreSQL 행 수준 보안: 백업은 본인 것만 보이고 쓸 수 있다."""

    dependencies = [("agents", "0002_agent_backup")]

    operations = [enable_owner_rls("agents_agentbackup")]
