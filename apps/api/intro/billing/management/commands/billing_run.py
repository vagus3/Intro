"""구독 정기 작업. 운영에서는 1시간마다 실행한다(cron, Cloud Scheduler 등).

    python manage.py billing_run            # 실제 실행
    python manage.py billing_run --dry-run  # 할 일만 출력

1. 자동 갱신: 기간이 끝났고 자동 갱신이 켜진 구독을 결제한다. 실패하면 1일, 2일 뒤 다시(총 3번), 그래도
   실패하면 Free로 돌린다.
2. 만료: 자동 갱신이 꺼진 채 기간이 끝난 구독을 Free로 돌린다.
3. 갱신 고지: 자동 결제 7일 전에 금액·날짜를 메일로 알린다(구독경제 소비자 보호 지침).
4. 체험 종료 고지: 체험이 끝나기 2일 전에 알린다(체험 뒤 자동 결제는 없음).
5. 결제창을 열고 하루 넘게 끝내지 않은 주문은 실패로 닫는다.
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db.models import F, Q
from django.utils import timezone

from intro.billing import entitlements, service
from intro.billing.models import BillingClock, LedgerEntry, Payment, Subscription
from intro.security.rls import owner_scope

RENEWAL_NOTICE = timedelta(days=7)
TRIAL_NOTICE = timedelta(days=2)
STALE_ORDER = timedelta(days=1)


class Command(BaseCommand):
    help = "자동 갱신·만료·고지 메일·버려진 주문 정리(1시간마다 실행)."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="바꾸지 않고 할 일만 출력")

    def handle(self, *args, dry_run: bool = False, **options):
        now = timezone.now()
        users = get_user_model().objects
        counts = {
            "renewed": 0,
            "failed": 0,
            "expired": 0,
            "renewal_notices": 0,
            "trial_notices": 0,
            "stale": 0,
        }

        due = BillingClock.objects.filter(period_end__lte=now).filter(
            Q(next_retry_at__isnull=True) | Q(next_retry_at__lte=now)
        )
        for clock in due:
            if dry_run:
                self.stdout.write(f"due {clock.owner_id} auto_renew={clock.auto_renew}")
                continue
            with owner_scope(clock.owner_id):
                sub = Subscription.objects.filter(owner_id=clock.owner_id).first()
                if sub is None or sub.status not in (
                    Subscription.Status.ACTIVE,
                    Subscription.Status.PAST_DUE,
                ):
                    BillingClock.objects.filter(pk=clock.pk).update(period_end=None, next_retry_at=None)
                    continue
                if clock.auto_renew:
                    payment = service.renew(sub, now)
                    counts["renewed" if payment else "failed"] += 1
                else:
                    service.expire(sub, now)
                    counts["expired"] += 1

        notices = BillingClock.objects.filter(
            auto_renew=True, period_end__gt=now, period_end__lte=now + RENEWAL_NOTICE
        ).exclude(renewal_notice_for=F("period_end"))
        for clock in notices:
            if dry_run:
                self.stdout.write(f"renewal notice {clock.owner_id}")
                continue
            with owner_scope(clock.owner_id):
                sub = Subscription.objects.filter(owner_id=clock.owner_id).first()
                if sub and sub.auto_renew:
                    service.notify_renewal(users.filter(pk=clock.owner_id).first(), sub)
                    counts["renewal_notices"] += 1
            BillingClock.objects.filter(pk=clock.pk).update(renewal_notice_for=clock.period_end)

        trials = BillingClock.objects.filter(
            trial_ends_at__gt=now, trial_ends_at__lte=now + TRIAL_NOTICE
        ).exclude(trial_notice_for=F("trial_ends_at"))
        for clock in trials:
            if dry_run:
                self.stdout.write(f"trial notice {clock.owner_id}")
                continue
            with owner_scope(clock.owner_id):
                state = entitlements.standing(clock.owner_id, now)
                if state.trial and state.subscription is not None:
                    service.notify_trial_end(users.filter(pk=clock.owner_id).first(), state.subscription)
                    counts["trial_notices"] += 1
            BillingClock.objects.filter(pk=clock.pk).update(trial_notice_for=clock.trial_ends_at)

        stale = LedgerEntry.objects.filter(
            status="pending", created_at__lt=now - STALE_ORDER, owner__isnull=False
        )
        for entry in stale:
            if dry_run:
                self.stdout.write(f"stale order {entry.order_id}")
                continue
            with owner_scope(entry.owner_id):
                Payment.objects.filter(order_id=entry.order_id, status=Payment.Status.PENDING).update(
                    status=Payment.Status.FAILED, failure_code="abandoned"
                )
            LedgerEntry.objects.filter(pk=entry.pk).update(status=Payment.Status.FAILED)
            counts["stale"] += 1

        self.stdout.write(" ".join(f"{k}={v}" for k, v in counts.items()))
