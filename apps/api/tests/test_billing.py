"""구독·결제: 기본 Free, 본인확인, 한 번 결제·자동 갱신, 체험, 환불, 웹훅, 정기 작업, 등급 한도.

결제는 가짜 대행사(FakeGateway)로 돈이 오가지 않는다. paymentKey 규칙: fake_<수단>_<무작위>.
"""

import json
from datetime import timedelta
from pathlib import Path

import pytest
from django.core.management import call_command
from django.db import connection
from django.test import Client
from django.utils import timezone

from intro.audit.models import AuditEvent
from intro.billing import entitlements, gateway, identity, plans
from intro.billing.models import (
    BillingClock,
    IdentityVerification,
    LedgerEntry,
    Payment,
    Subscription,
    UsageEvent,
)
from intro.security.rls import owner_scope


@pytest.fixture(autouse=True)
def _fresh_providers():
    gateway.get_gateway.cache_clear()
    identity.get_identity.cache_clear()
    yield
    gateway.get_gateway.cache_clear()
    identity.get_identity.cache_clear()


@pytest.fixture
def billing_on(settings):
    settings.INTRO_BILLING_PROVIDER = "fake"
    settings.INTRO_IDENTITY_PROVIDER = "fake"
    settings.INTRO_IDENTITY_PEPPER = "pepper-for-tests"


def post(client, path, body=None):
    return client.post(f"/api/v1/billing{path}", data=json.dumps(body or {}), content_type="application/json")


def get(client, path):
    return client.get(f"/api/v1/billing{path}")


def verify(client, tx="fake-adult"):
    res = post(client, "/identity/complete", {"tx_id": tx})
    assert res.status_code == 200, res.content
    return res.json()


def buy(client, plan="lite", period="month", method="card"):
    order = post(client, "/orders", {"plan": plan, "period": period})
    assert order.status_code == 200, order.content
    order = order.json()
    key = f"fake_{method}_{order['order_id'][-10:]}"
    res = post(
        client,
        "/orders/confirm",
        {"payment_key": key, "order_id": order["order_id"], "amount": order["amount"]},
    )
    return order, res


def subscribe_auto(client, plan="lite", period="month", auth_key="fake-auth-ok"):
    start = post(client, "/auto/start", {"plan": plan, "period": period})
    assert start.status_code == 200, start.content
    res = post(
        client,
        "/auto/complete",
        {"auth_key": auth_key, "customer_key": start.json()["customer_key"], "plan": plan, "period": period},
    )
    assert res.status_code == 200, res.content
    return res.json()


def move_period_end(user, when):
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        sub.current_period_end = when
        sub.save()
    BillingClock.objects.filter(owner_id=user.pk).update(period_end=when)


# --- 카탈로그·기본 상태 ---------------------------------------------------------


def test_web_copy_of_plans_matches_the_server_catalog():
    root = Path(__file__).resolve().parents[3]
    web = json.loads((root / "apps/web/src/lib/plans.json").read_text(encoding="utf-8"))
    assert web == plans.catalog(), (
        "apps/web/src/lib/plans.json을 apps/api/intro/billing/plans.json과 맞추세요."
    )


def test_new_member_is_free_by_default(user, client_for):
    res = get(client_for(user), "/me")
    assert res.status_code == 200, res.content
    data = res.json()
    assert (data["plan"], data["plan_name"], data["status"]) == ("free", "Free", "free")
    assert data["usage"]["daily_limit"] == 5
    assert data["identity"] == {"verified": False, "verified_at": None, "adult": None}
    assert data["enforced"] is False  # 결제를 켜기 전에는 등급 한도를 적용하지 않음
    with owner_scope(user.pk):
        assert not Subscription.objects.exists()  # 조회만으로 행을 만들지 않음


def test_plans_and_config_are_public_and_carry_no_secret(db, settings):
    settings.INTRO_TOSS_SECRET_KEY = "test_sk_should_never_leave"
    client = Client()
    catalog = get(client, "/plans").json()
    assert [p["id"] for p in catalog["plans"]] == ["free", "lite", "frontier"]
    assert catalog["plans"][1]["price"] == {"month": 9900, "quarter": 24900}
    config = get(client, "/config")
    assert config.status_code == 200
    assert config.json()["enabled"] is False
    assert "test_sk_" not in config.content.decode()


def test_payments_are_closed_until_billing_is_turned_on(user, client_for):
    res = post(client_for(user), "/orders", {"plan": "lite", "period": "month"})
    assert res.status_code == 503
    assert res.json()["code"] == "billing_unavailable"


def test_billing_endpoints_need_login(db):
    assert get(Client(), "/me").status_code == 401
    assert post(Client(), "/orders", {"plan": "lite", "period": "month"}).status_code == 401


# --- 본인확인 -----------------------------------------------------------------


def test_first_payment_needs_identity_verification(user, client_for, billing_on):
    res = post(client_for(user), "/orders", {"plan": "lite", "period": "month"})
    assert res.status_code == 403
    assert res.json()["code"] == "identity_required"


def test_identity_keeps_only_year_and_hash(user, client_for, billing_on):
    client = client_for(user)
    start = post(client, "/identity/start").json()
    assert start["provider"] == "fake" and start["tx_id"].startswith("fake-")
    data = verify(client, start["tx_id"])
    assert data["verified"] is True and data["adult"] is True
    with owner_scope(user.pk):
        iv = IdentityVerification.objects.get(owner_id=user.pk)
    assert iv.birth_year == 1999 and len(iv.ci_hash) == 64
    assert "FAKECI" not in iv.ci_hash  # CI 원문은 저장하지 않음


def test_minor_cannot_pay_but_keeps_free(user, client_for, billing_on):
    client = client_for(user)
    res = post(client, "/identity/complete", {"tx_id": "fake-minor-1"})
    assert res.status_code == 403 and res.json()["code"] == "minor"
    res = post(client, "/orders", {"plan": "lite", "period": "month"})
    assert res.status_code == 403 and res.json()["code"] == "minor"
    assert get(client, "/me").json()["plan"] == "free"


# --- 한 번 결제 -----------------------------------------------------------------


def test_one_time_payment_turns_on_lite(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order, res = buy(client, "lite", "month")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["payment"]["status"] == "done" and body["payment"]["amount"] == 9900
    me = body["me"]
    assert (me["plan"], me["status"], me["period"], me["auto_renew"]) == ("lite", "active", "month", False)
    assert me["usage"]["hourly_limit"] == 60 and me["usage"]["daily_limit"] == 300
    assert me["next_payment"] is None
    days = (timezone.datetime.fromisoformat(me["period_end"]) - timezone.now()).days
    assert 29 <= days <= 30
    history = get(client, "/payments").json()
    assert [p["order_id"] for p in history] == [order["order_id"]]
    entry = LedgerEntry.objects.get(order_id=order["order_id"])
    assert (entry.owner_id, entry.amount, entry.status) == (user.pk, 9900, "done")


def test_confirm_rejects_a_changed_amount(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order = post(client, "/orders", {"plan": "frontier", "period": "month"}).json()
    assert order["amount"] == 19900
    res = post(
        client,
        "/orders/confirm",
        {"payment_key": "fake_card_x1", "order_id": order["order_id"], "amount": 100},
    )
    assert res.status_code == 400 and res.json()["code"] == "amount_mismatch"
    assert get(client, "/me").json()["plan"] == "free"
    assert not [c for c in gateway.get_gateway().calls if c[0] == "confirm"]  # 대행사에 승인 요청도 안 감


def test_confirm_twice_charges_once(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order = post(client, "/orders", {"plan": "lite", "period": "month"}).json()
    body = {"payment_key": "fake_card_twice", "order_id": order["order_id"], "amount": order["amount"]}
    assert post(client, "/orders/confirm", body).status_code == 200
    assert post(client, "/orders/confirm", body).status_code == 200  # 새로고침
    assert len([c for c in gateway.get_gateway().calls if c[0] == "confirm"]) == 1
    with owner_scope(user.pk):
        assert Payment.objects.filter(status=Payment.Status.DONE).count() == 1


def test_easy_pay_provider_is_recorded(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    _, res = buy(client, "lite", "month", method="kakaopay")
    payment = res.json()["payment"]
    assert (payment["method"], payment["easy_pay_provider"]) == ("간편결제", "카카오페이")


def test_declined_card_leaves_member_free(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order = post(client, "/orders", {"plan": "lite", "period": "month"}).json()
    res = post(
        client,
        "/orders/confirm",
        {"payment_key": "fake_card_decline", "order_id": order["order_id"], "amount": order["amount"]},
    )
    assert res.status_code == 402 and res.json()["code"] == "payment_failed"
    assert get(client, "/me").json()["plan"] == "free"
    assert get(client, "/payments").json()[0]["status"] == "failed"


def test_another_plan_waits_until_the_period_ends(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    buy(client, "lite", "month")
    res = post(client, "/orders", {"plan": "frontier", "period": "month"})
    assert res.status_code == 409 and res.json()["code"] == "plan_conflict"


def test_buying_the_same_plan_again_extends_the_period(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    _, first = buy(client, "lite", "month")
    _, second = buy(client, "lite", "month")
    end1 = timezone.datetime.fromisoformat(first.json()["me"]["period_end"])
    end2 = timezone.datetime.fromisoformat(second.json()["me"]["period_end"])
    assert end2 - end1 == timedelta(days=30)


# --- 체험 ---------------------------------------------------------------------


def test_trial_is_frontier_for_seven_days_and_once_per_person(user, other_user, client_for, billing_on):
    client = client_for(user)
    verify(client, "fake-a-person-kim")
    res = post(client, "/trial")
    assert res.status_code == 200, res.content
    me = res.json()
    assert (me["plan"], me["status"], me["trial"], me["trial_used"]) == ("frontier", "trial", True, True)
    assert me["usage"]["frontier_limit"] == 10
    assert post(client, "/trial").status_code == 409

    other = client_for(other_user)
    verify(other, "fake-b-person-kim")  # 같은 사람(같은 CI)의 다른 계정
    res = post(other, "/trial")
    assert res.status_code == 409 and res.json()["code"] == "trial_used"


def test_trial_needs_billing_and_identity(user, client_for):
    res = post(client_for(user), "/trial")
    assert res.status_code == 503 and res.json()["code"] == "trial_unavailable"


def test_trial_frontier_tasks_fall_back_to_advanced_after_ten(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    post(client, "/trial")
    with owner_scope(user.pk):
        first = entitlements.authorize(user.pk, "draft")
        assert (first.allowed, first.tier) == (True, "frontier")
        for _ in range(10):
            entitlements.record_usage(user.pk, task="draft", decision=first)
        after = entitlements.authorize(user.pk, "draft")
        assert (after.allowed, after.tier) == (True, "advanced")
        assert entitlements.authorize(user.pk, "translate").tier == "advanced"  # 번역은 처음부터 고급


# --- 등급 한도 -----------------------------------------------------------------


def translate(client, text="하나"):
    return client.post(
        "/api/v1/ai/translate",
        data=json.dumps({"target": "ja", "items": [{"key": "k0", "text": text, "kind": "prose"}]}),
        content_type="application/json",
    )


def test_free_plan_allows_five_ai_requests_a_day(user, client_for, billing_on):
    client = client_for(user)
    for i in range(5):
        assert translate(client, f"문장 {i}").status_code == 200
    res = translate(client, "여섯 번째")
    assert res.status_code == 429
    assert (res.json()["code"], res.json()["plan"]) == ("daily_limit", "free")
    me = get(client, "/me").json()
    assert me["usage"]["today"] == 5 and me["enforced"] is True
    with owner_scope(user.pk):
        events = list(UsageEvent.objects.values_list("task", "tier", "status"))
    assert events == [("translate", "basic", "ok")] * 5


def test_frontier_tasks_are_one_hundred_a_month(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    _, res = buy(client, "frontier", "quarter")
    assert res.json()["me"]["usage"]["frontier_limit"] == 300
    assert res.json()["me"]["usage"]["hourly_limit"] == 60


def test_failed_ai_requests_do_not_count(user, billing_on):
    with owner_scope(user.pk):
        decision = entitlements.authorize(user.pk, "translate")
        for _ in range(5):
            entitlements.record_usage(
                user.pk, task="translate", decision=decision, status=UsageEvent.Status.ERROR
            )
        assert entitlements.authorize(user.pk, "translate").allowed


def test_plan_limits_are_not_enforced_while_billing_is_off(user):
    with owner_scope(user.pk):
        decision = entitlements.authorize(user.pk, "translate")
        for _ in range(6):
            entitlements.record_usage(user.pk, task="translate", decision=decision)
        assert entitlements.authorize(user.pk, "translate").allowed


# --- 자동 갱신 -----------------------------------------------------------------


def test_auto_renew_registers_card_and_charges_first_period(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    body = subscribe_auto(client, "frontier", "month")
    assert body["payment"]["kind"] == "billing_first" and body["payment"]["amount"] == 19900
    me = body["me"]
    assert (me["plan"], me["auto_renew"]) == ("frontier", True)
    assert me["card"] == {"company": "신한", "number": "4330****"}
    assert me["next_payment"]["amount"] == 19900
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        assert b"fake_bk_" not in bytes(sub.secret_ct)  # 빌링키는 봉인되어 저장
        assert sub.secret["billing_key"].startswith("fake_bk_")
    audit = json.dumps([e.meta for e in AuditEvent.objects.filter(action__startswith="billing.")])
    assert "fake_bk_" not in audit and "4330" not in audit


def test_auto_complete_rejects_another_customer_key(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    post(client, "/auto/start", {"plan": "lite", "period": "month"})
    res = post(
        client,
        "/auto/complete",
        {"auth_key": "fake-auth", "customer_key": "someone-elses-key", "plan": "lite", "period": "month"},
    )
    assert res.status_code == 400 and res.json()["code"] == "customer_mismatch"


def test_billing_run_renews_when_the_period_ends(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    move_period_end(user, timezone.now() - timedelta(minutes=1))
    call_command("billing_run")
    me = get(client, "/me").json()
    assert (me["plan"], me["status"]) == ("lite", "active")
    kinds = [p["kind"] for p in get(client, "/payments").json()]
    assert kinds == ["renewal", "billing_first"]


def test_billing_run_retries_twice_then_falls_back_to_free(user, client_for, billing_on, mailoutbox):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        sub.secret = {**sub.secret, "billing_key": "fake_bk_decline_card"}
        sub.save()
    move_period_end(user, timezone.now() - timedelta(minutes=1))

    call_command("billing_run")
    me = get(client, "/me").json()
    assert me["status"] == "past_due" and me["plan"] == "lite"  # 다시 시도하는 동안은 혜택 유지
    for _ in range(2):
        with owner_scope(user.pk):
            Subscription.objects.filter(owner_id=user.pk).update(next_retry_at=timezone.now())
        BillingClock.objects.filter(owner_id=user.pk).update(next_retry_at=timezone.now())
        call_command("billing_run")
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        assert (sub.status, sub.auto_renew) == (Subscription.Status.EXPIRED, False)
        assert Payment.objects.filter(kind="renewal", status="failed").count() == 3
    assert any("Free로 바뀌었어요" in m.subject for m in mailoutbox)


def test_turning_auto_renew_off_ends_at_period_end(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    me = post(client, "/auto-renew", {"enabled": False}).json()
    assert me["auto_renew"] is False and me["next_payment"] is None
    move_period_end(user, timezone.now() - timedelta(minutes=1))
    call_command("billing_run")
    assert get(client, "/me").json()["plan"] == "free"
    assert [p["kind"] for p in get(client, "/payments").json()] == ["billing_first"]


def test_renewal_notice_goes_out_once_seven_days_before(user, client_for, billing_on, mailoutbox):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    move_period_end(user, timezone.now() + timedelta(days=6))
    call_command("billing_run")
    call_command("billing_run")
    notices = [m for m in mailoutbox if "자동 결제" in m.subject]
    assert len(notices) == 1 and "9,900원" in notices[0].subject


# --- 환불 ---------------------------------------------------------------------


def test_full_refund_within_seven_days_without_paid_ai(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order, _ = buy(client, "lite", "month")
    quote = get(client, "/refund-quote").json()
    assert (quote["amount"], quote["reason"]) == (9900, "unused_within_7_days")
    res = post(client, "/refund")
    assert res.status_code == 200, res.content
    assert res.json()["me"]["plan"] == "free"
    payment = get(client, "/payments").json()[0]
    assert (payment["status"], payment["refunded_amount"]) == ("canceled", 9900)
    assert LedgerEntry.objects.get(order_id=order["order_id"]).refunded_amount == 9900


def test_monthly_payment_after_paid_ai_is_not_refundable(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    buy(client, "lite", "month")
    with owner_scope(user.pk):
        decision = entitlements.authorize(user.pk, "draft")
        entitlements.record_usage(user.pk, task="draft", decision=decision)
    quote = get(client, "/refund-quote").json()
    assert (quote["amount"], quote["reason"]) == (0, "monthly_used")
    res = post(client, "/refund")
    assert res.status_code == 409 and res.json()["code"] == "not_refundable"


def test_quarterly_refund_subtracts_started_months(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    buy(client, "lite", "quarter")
    with owner_scope(user.pk):
        decision = entitlements.authorize(user.pk, "draft")
        entitlements.record_usage(user.pk, task="draft", decision=decision)
    assert get(client, "/refund-quote").json()["amount"] == 24900 - 9900
    with owner_scope(user.pk):
        Payment.objects.filter(owner_id=user.pk).update(approved_at=timezone.now() - timedelta(days=35))
    assert get(client, "/refund-quote").json()["amount"] == 24900 - 2 * 9900


# --- 웹훅 ---------------------------------------------------------------------


def webhook(body):
    return Client().post("/api/v1/billing/webhook", data=json.dumps(body), content_type="application/json")


def test_webhook_ignores_unknown_orders(db, billing_on):
    res = webhook({"eventType": "PAYMENT_STATUS_CHANGED", "data": {"paymentKey": "x", "orderId": "nope-123"}})
    assert res.status_code == 200


def test_webhook_syncs_a_cancel_made_at_toss(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    _, res = buy(client, "lite", "month")
    payment = res.json()["payment"]
    with owner_scope(user.pk):
        key = Payment.objects.get(order_id=payment["order_id"]).payment_key
    gateway.get_gateway().cancel(
        payment_key=key, reason="상점 관리자에서 취소", amount=9900, idempotency_key="t1"
    )
    # 본문의 status는 믿지 않는다(DONE이라고 보내도 다시 조회한 CANCELED로 맞춘다).
    res = webhook(
        {
            "eventType": "PAYMENT_STATUS_CHANGED",
            "data": {"paymentKey": key, "orderId": payment["order_id"], "status": "DONE"},
        }
    )
    assert res.status_code == 200
    assert get(client, "/me").json()["plan"] == "free"
    assert get(client, "/payments").json()[0]["status"] == "canceled"


# --- 탈퇴 ---------------------------------------------------------------------


def test_withdrawal_keeps_the_ledger_without_the_owner(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    order, _ = buy(client, "lite", "month")
    with owner_scope(user.pk):  # 탈퇴 API처럼 본인 RLS 컨텍스트에서 지운다
        user.delete()
    entry = LedgerEntry.objects.get(order_id=order["order_id"])
    assert entry.owner_id is None and entry.amount == 9900


@pytest.mark.skipif(connection.vendor != "postgresql", reason="PostgreSQL 전용(RLS)")
def test_billing_rows_are_isolated_by_owner(user, other_user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    buy(client, "lite", "month")
    with owner_scope(other_user.pk):
        # .for_owner()를 빼먹어도 DB가 다른 회원의 결제·구독·본인확인을 돌려주지 않는다
        assert Payment.objects.count() == 0
        assert Subscription.objects.count() == 0
        assert IdentityVerification.objects.count() == 0
    assert LedgerEntry.objects.count() == 1  # 전역 장부는 웹훅·정기 작업이 주인을 찾는 색인


def test_export_includes_billing_without_the_billing_key(user, client_for, billing_on, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    data = client.post("/api/v1/me/export").json()["billing"]
    assert data["subscription"]["plan"] == "lite"
    assert data["subscription"]["card"] == {"company": "신한", "number": "4330****"}
    assert [p["kind"] for p in data["payments"]] == ["billing_first"]
    assert data["identity"]["birth_year"] == 1999
    assert "fake_bk_" not in json.dumps(data)


def delete(client, path):
    return client.delete(f"/api/v1/billing{path}")


def test_first_charge_failure_does_not_keep_the_new_card(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    start = post(client, "/auto/start", {"plan": "lite", "period": "month"}).json()
    res = post(
        client,
        "/auto/complete",
        {
            "auth_key": "fake-auth-decline-charge",
            "customer_key": start["customer_key"],
            "plan": "lite",
            "period": "month",
        },
    )
    assert res.status_code == 402 and res.json()["code"] == "payment_failed"
    assert get(client, "/me").json()["card"] is None
    with owner_scope(user.pk):
        assert Subscription.objects.get(owner_id=user.pk).secret is None


def test_replace_card_keeps_period_and_charges_nothing(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    with owner_scope(user.pk):
        old_key = Subscription.objects.get(owner_id=user.pk).secret["billing_key"]
        payments_before = Payment.objects.filter(owner_id=user.pk).count()
    started = post(client, "/card/start").json()
    res = post(
        client, "/card/complete", {"auth_key": "fake-auth-new", "customer_key": started["customer_key"]}
    )
    assert res.status_code == 200, res.content
    assert res.json()["auto_renew"] is True and res.json()["card"]
    with owner_scope(user.pk):
        assert Subscription.objects.get(owner_id=user.pk).secret["billing_key"] != old_key
        assert Payment.objects.filter(owner_id=user.pk).count() == payments_before


def test_replace_card_rejects_other_customer_key_and_free_members(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    assert post(client, "/card/start").status_code == 409
    subscribe_auto(client, "lite", "month")
    res = post(client, "/card/complete", {"auth_key": "fake-auth-new", "customer_key": "someone-elses-key"})
    assert res.status_code == 400 and res.json()["code"] == "customer_mismatch"


def test_remove_card_turns_off_renewal_but_keeps_the_period(user, client_for, billing_on):
    client = client_for(user)
    verify(client)
    subscribe_auto(client, "lite", "month")
    res = delete(client, "/card")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["card"] is None and body["auto_renew"] is False and body["plan"] == "lite"
    with owner_scope(user.pk):
        assert Subscription.objects.get(owner_id=user.pk).secret is None
    assert delete(client, "/card").status_code == 200  # 두 번 불러도 같다


def _past_due_with_card(client, user, billing_key):
    verify(client)
    subscribe_auto(client, "lite", "month")
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        sub.secret = {**sub.secret, "billing_key": billing_key}
        sub.save()
    move_period_end(user, timezone.now() - timedelta(minutes=1))
    call_command("billing_run")


def test_stopped_card_skips_retries_and_asks_for_a_new_card(
    user, client_for, billing_on, mailoutbox, settings
):
    settings.FRONTEND_URL = "https://intro.example"
    client = client_for(user)
    _past_due_with_card(client, user, "fake_bk_stopped_card")
    me = get(client, "/me").json()
    assert me["status"] == "past_due" and me["plan"] == "lite"  # 유예 동안 혜택 유지
    assert me["payment_issue"]["reason"] == "card_unusable"
    assert "카드를 쓸 수 없어요" in me["payment_issue"]["message"]
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        assert sub.next_retry_at > timezone.now() + timedelta(days=1)  # 매일 다시 시도하지 않는다
    call_command("billing_run")  # 같은 날 다시 돌려도 더 시도하지 않는다
    with owner_scope(user.pk):
        assert Payment.objects.filter(kind="renewal", status="failed").count() == 1
    mail = [m for m in mailoutbox if "자동 결제에 실패" in m.subject][-1]
    assert "https://intro.example/settings/billing" in mail.body and "카드를 쓸 수 없어요" in mail.body


def test_replacing_the_card_during_grace_charges_right_away(user, client_for, billing_on):
    client = client_for(user)
    _past_due_with_card(client, user, "fake_bk_stopped_card")
    started = post(client, "/card/start").json()
    assert (
        post(
            client, "/card/complete", {"auth_key": "fake-auth-new", "customer_key": started["customer_key"]}
        ).status_code
        == 200
    )
    call_command("billing_run")
    me = get(client, "/me").json()
    assert me["status"] == "active" and me["payment_issue"] is None
    with owner_scope(user.pk):
        assert Payment.objects.filter(kind="renewal", status="done").count() == 1


def test_stopped_card_that_is_never_replaced_falls_to_free(user, client_for, billing_on):
    client = client_for(user)
    _past_due_with_card(client, user, "fake_bk_stopped_card")
    with owner_scope(user.pk):
        Subscription.objects.filter(owner_id=user.pk).update(next_retry_at=timezone.now())
    BillingClock.objects.filter(owner_id=user.pk).update(next_retry_at=timezone.now())
    call_command("billing_run")
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
        assert (sub.status, sub.auto_renew) == (Subscription.Status.EXPIRED, False)


def test_insufficient_balance_keeps_the_daily_retry_with_its_own_message(
    user, client_for, billing_on, mailoutbox
):
    client = client_for(user)
    _past_due_with_card(client, user, "fake_bk_decline_card")
    me = get(client, "/me").json()
    assert me["payment_issue"]["reason"] == "insufficient"
    mail = [m for m in mailoutbox if "자동 결제에 실패" in m.subject][-1]
    assert "잔액이 부족해요" in mail.body


def test_failure_reasons_follow_toss_codes():
    from intro.billing.service import failure_reason

    assert failure_reason("INVALID_CARD_LOST_OR_STOLEN") == "card_unusable"
    assert failure_reason("INVALID_CARD_EXPIRATION") == "card_unusable"
    assert failure_reason("REJECT_ACCOUNT_PAYMENT") == "insufficient"
    assert failure_reason("EXCEED_MAX_ONE_DAY_AMOUNT") == "insufficient"
    assert failure_reason("NETWORK") == "temporary"
    assert failure_reason("UNAUTHORIZED_KEY") == "temporary"  # 우리 설정 문제는 사용자 탓으로 돌리지 않는다
