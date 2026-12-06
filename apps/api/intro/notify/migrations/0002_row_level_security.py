from django.db import migrations

from intro.security.rls import enable_owner_rls


class Migration(migrations.Migration):
    """PostgreSQL 행 수준 보안: 구독은 본인 것만 보이고 지울 수 있다."""

    dependencies = [("notify", "0001_push_subscription")]

    operations = [enable_owner_rls("notify_pushsubscription")]
