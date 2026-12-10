from django.db import migrations

from intro.security.rls import enable_owner_rls


class Migration(migrations.Migration):
    """사용자 소유 결제 데이터에 RLS를 건다. 전역 색인(BillingClock·LedgerEntry·IdentityKey)은 개인정보가 없고
    갱신 작업·웹훅이 주인을 찾는 데 쓰므로 RLS를 걸지 않는다."""

    dependencies = [("billing", "0001_initial")]

    operations = [
        enable_owner_rls(
            "billing_subscription",
            "billing_payment",
            "billing_usageevent",
            "billing_identityverification",
        ),
    ]
