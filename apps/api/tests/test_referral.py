"""친구 초대: 초대 코드, 코드 입력, 보상(체험 뒤·체험 중·유료·체험 전), 가짜 계정 막기, 내보내기.

결제·본인확인은 가짜 제공자로 돈이 오가지 않는다.
같은 사람 흉내: tx_id 끝의 '-person-<이름>'이 같으면 같은 CI.
"""

import json
from datetime import datetime, timedelta

import pytest
from django.utils import timezone

from intro.accounts.models import User
from intro.audit.models import AuditEvent
from intro.billing import gateway, identity
from intro.billing.models import BillingClock, IdentityKey, Referral, Subscription
from intro.billing.referrals import ALPHABET, CODE_LENGTH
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


def verify(client, person):
    res = post(client, "/identity/complete", {"tx_id": f"fake-{person}-person-{person}"})
    assert res.status_code == 200, res.content
    # 초대 판정이 다른 회원의 범위로 바꿨다가 되돌리지 못하면(RLS) 내 본인확인이 안 보인다.
    assert res.json()["verified"] is True
    return res.json()


def member(email, joined_days_ago=0):
    user = User.objects.create_user(email)
    if joined_days_ago:
        User.objects.filter(pk=user.pk).update(date_joined=timezone.now() - timedelta(days=joined_days_ago))
        user.refresh_from_db()
    return user


def code_of(client):
    data = get(client, "/referral").json()
    assert data["code"], data
    return data["code"]


def join_with(client_for, code, email):
    """새 회원이 가입하고 초대 코드를 입력한다."""
    friend = member(email)
    client = client_for(friend)
    res = post(client, "/referral/redeem", {"code": code})
    assert res.status_code == 200, res.content
    return friend, client


def end_trial(user):
    """체험이 어제 끝난 상태로 돌린다."""
    now = timezone.now()
    with owner_scope(user.pk):
        Subscription.objects.filter(owner_id=user.pk).update(
            trial_started_at=now - timedelta(days=8), trial_ends_at=now - timedelta(days=1)
        )
    BillingClock.objects.filter(owner_id=user.pk).update(trial_ends_at=now - timedelta(days=1))


def at(value):
    return datetime.fromisoformat(value)


def close(a, b):
    return abs(a - b) < timedelta(minutes=1)


# --- 코드 ---------------------------------------------------------------------


def test_referral_is_closed_until_billing_and_identity_are_on(user, other_user, client_for):
    data = get(client_for(user), "/referral").json()
    assert (data["available"], data["code"], data["can_redeem"]) == (False, None, False)
    res = post(client_for(other_user), "/referral/redeem", {"code": "ABCDEFGH"})
    assert res.status_code == 503 and res.json()["code"] == "referral_unavailable"


def test_code_comes_after_identity_verification_and_stays_the_same(user, client_for, billing_on):
    client = client_for(user)
    data = get(client, "/referral").json()
    assert data["available"] is True and data["code"] is None  # 본인확인 전에는 코드가 없다
    assert (data["reward_days"], data["redeem_days"]) == (7, 7)
    verify(client, "kim")
    code = code_of(client)
    assert len(code) == CODE_LENGTH and set(code) <= set(ALPHABET)
    assert code_of(client) == code


def test_plans_publish_the_referral_terms(db):
    from django.test import Client

    assert Client().get("/api/v1/billing/plans").json()["referral"] == {"days": 7, "redeem_days": 7}


# --- 보상 ---------------------------------------------------------------------


def test_after_the_trial_a_friend_brings_back_a_frontier_week(
    user, client_for, billing_on, mailoutbox, django_capture_on_commit_callbacks
):
    inviter = client_for(user)
    verify(inviter, "kim")
    assert post(inviter, "/trial").status_code == 200
    end_trial(user)
    assert get(inviter, "/me").json()["plan"] == "free"

    friend, friend_client = join_with(client_for, code_of(inviter), "friend@example.com")
    mine = get(friend_client, "/referral").json()
    assert mine["redeemed"]["status"] == "pending" and mine["can_redeem"] is False
    assert get(inviter, "/referral").json()["pending"] == 1
    assert get(inviter, "/me").json()["plan"] == "free"  # 친구가 본인확인을 마치기 전에는 그대로

    with django_capture_on_commit_callbacks(execute=True):
        verify(friend_client, "lee")
    me = get(inviter, "/me").json()
    assert (me["plan"], me["status"], me["trial_used"]) == ("frontier", "trial", True)
    assert close(at(me["period_end"]), timezone.now() + timedelta(days=7))
    assert me["usage"]["frontier_limit"] == 10
    stats = get(inviter, "/referral").json()
    assert (stats["invited"], stats["rewarded"], stats["pending"], stats["earned_days"]) == (1, 1, 0, 7)
    assert get(friend_client, "/referral").json()["redeemed"]["status"] == "rewarded"
    mail = [m for m in mailoutbox if "친구 초대" in m.subject]
    assert len(mail) == 1 and mail[0].to == [user.email]
    assert "friend@example.com" not in mail[0].body  # 친구가 누구인지는 쓰지 않는다
    reward = AuditEvent.objects.get(action="billing.referral.reward")
    assert reward.subject_id == user.pk and reward.meta == {"days": 7, "applied": "window"}


def test_a_running_trial_gets_seven_more_days_and_ten_more_tasks(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    started = post(inviter, "/trial").json()
    _, friend_client = join_with(client_for, code_of(inviter), "friend@example.com")
    verify(friend_client, "lee")
    me = get(inviter, "/me").json()
    assert at(me["period_end"]) - at(started["period_end"]) == timedelta(days=7)
    assert me["usage"]["frontier_limit"] == 20


def test_a_paid_period_gets_longer_and_the_renewal_moves(
    user, client_for, billing_on, mailoutbox, django_capture_on_commit_callbacks
):
    from tests.test_billing import subscribe_auto

    inviter = client_for(user)
    verify(inviter, "kim")
    before = at(subscribe_auto(inviter, "lite", "month")["me"]["period_end"])
    _, friend_client = join_with(client_for, code_of(inviter), "friend@example.com")
    with django_capture_on_commit_callbacks(execute=True):
        verify(friend_client, "lee")
    mail = [m for m in mailoutbox if "친구 초대" in m.subject]
    # Frontier가 아니라 쓰고 있는 Lite의 기간이 늘어난다.
    assert [m.subject for m in mail] == ["[intro] 친구 초대로 이용 기간이 7일 늘었어요"]
    assert "다음 자동 결제도 그날로 미뤄졌어요" in mail[0].body
    me = get(inviter, "/me").json()
    assert (me["plan"], me["status"]) == ("lite", "active")
    assert at(me["period_end"]) - before == timedelta(days=7)
    assert at(me["next_payment"]["at"]) == at(me["period_end"])
    with owner_scope(user.pk):
        sub = Subscription.objects.get(owner_id=user.pk)
    assert BillingClock.objects.get(owner_id=user.pk).period_end == sub.current_period_end  # 갱신일도 옮겼다


def test_a_reward_before_the_trial_waits_and_lengthens_it(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    _, friend_client = join_with(client_for, code_of(inviter), "friend@example.com")
    verify(friend_client, "lee")
    assert get(inviter, "/referral").json()["bonus_days"] == 7
    me = get(inviter, "/me").json()
    assert (me["plan"], me["trial_used"]) == ("free", False)  # 체험 기회를 대신 써 버리지 않는다

    me = post(inviter, "/trial").json()
    assert close(at(me["period_end"]), timezone.now() + timedelta(days=14))
    assert me["usage"]["frontier_limit"] == 20
    assert get(inviter, "/referral").json()["bonus_days"] == 0


def test_each_friend_adds_another_week(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    post(inviter, "/trial")
    end_trial(user)
    code = code_of(inviter)
    for name in ("lee", "park", "choi"):
        _, friend_client = join_with(client_for, code, f"{name}@example.com")
        verify(friend_client, name)
    me = get(inviter, "/me").json()
    assert close(at(me["period_end"]), timezone.now() + timedelta(days=21))
    assert me["usage"]["frontier_limit"] == 30
    assert get(inviter, "/referral").json()["earned_days"] == 21


def test_a_friend_who_verified_first_counts_when_entering_the_code(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    friend = member("friend@example.com")
    friend_client = client_for(friend)
    verify(friend_client, "lee")
    res = post(friend_client, "/referral/redeem", {"code": code.lower()[:4] + "-" + code.lower()[4:]})
    assert res.status_code == 200, res.content
    assert res.json()["redeemed"] == {
        "code": code,
        "status": "rewarded",
        "redeemed_at": res.json()["redeemed"]["redeemed_at"],
    }
    assert get(inviter, "/referral").json()["bonus_days"] == 7


# --- 가짜 계정 막기 -----------------------------------------------------------------


def test_the_same_person_counts_once_across_accounts(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    _, first = join_with(client_for, code, "lee1@example.com")
    verify(first, "lee")
    second_user, second = join_with(client_for, code, "lee2@example.com")
    verify(second, "lee")  # 같은 사람이 계정을 하나 더 만들었다
    stats = get(inviter, "/referral").json()
    assert (stats["invited"], stats["rewarded"], stats["earned_days"]) == (2, 1, 7)
    assert get(second, "/referral").json()["redeemed"]["status"] == "rejected"
    assert Referral.objects.get(invitee_id=second_user.pk).reason == "person_seen"


def test_inviting_yourself_with_a_second_account_gives_nothing(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    _, alt = join_with(client_for, code_of(inviter), "kim-alt@example.com")
    verify(alt, "kim")
    assert get(inviter, "/referral").json()["earned_days"] == 0
    assert get(alt, "/referral").json()["redeemed"]["status"] == "rejected"


def test_a_counted_person_is_not_counted_again_after_leaving(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    later_user, later = join_with(client_for, code, "lee-later@example.com")  # 미리 만들어 둔 계정
    first_user, first = join_with(client_for, code, "lee@example.com")
    verify(first, "lee")
    with owner_scope(first_user.pk):  # 보상을 받게 한 뒤 탈퇴
        first_user.delete()
    verify(later, "lee")
    assert Referral.objects.get(invitee_id=later_user.pk).reason == "person_counted"
    assert get(inviter, "/referral").json()["earned_days"] == 7
    assert IdentityKey.objects.filter(referred_at__isnull=False).count() == 1


def test_a_friend_who_leaves_before_verifying_drops_out_of_the_count(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    friend, _ = join_with(client_for, code_of(inviter), "friend@example.com")
    assert get(inviter, "/referral").json()["pending"] == 1
    with owner_scope(friend.pk):
        friend.delete()
    stats = get(inviter, "/referral").json()
    assert (stats["invited"], stats["pending"]) == (0, 0)  # 앞으로도 판정할 수 없는 초대는 세지 않는다


def test_the_inviter_and_the_friend_must_be_different_people(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    friend = member("friend@example.com")
    friend_client = client_for(friend)
    verify(friend_client, "lee")
    verify(inviter, "lee")  # 초대한 회원이 친구의 휴대폰으로 다시 본인확인했다
    post(friend_client, "/referral/redeem", {"code": code})
    assert Referral.objects.get(invitee_id=friend.pk).reason == "same_person"
    assert get(inviter, "/referral").json()["earned_days"] == 0


def test_a_friend_of_a_deleted_inviter_gives_nothing(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    friend, friend_client = join_with(client_for, code_of(inviter), "friend@example.com")
    with owner_scope(user.pk):
        user.delete()
    verify(friend_client, "lee")
    referral = Referral.objects.get(invitee_id=friend.pk)
    assert (referral.status, referral.reason, referral.inviter_id) == ("rejected", "inviter_gone", None)


# --- 코드 입력 규칙 -------------------------------------------------------------


def test_redeem_rules(user, client_for, billing_on):
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    res = post(inviter, "/referral/redeem", {"code": code})
    assert res.status_code == 409 and res.json()["code"] == "referral_self"

    friend = client_for(member("friend@example.com"))
    for wrong in ("ABCDEFGH", "abc", "0O1I0O1I"):
        res = post(friend, "/referral/redeem", {"code": wrong})
        assert res.status_code == 404 and res.json()["code"] == "referral_invalid", wrong
    assert post(friend, "/referral/redeem", {"code": f" {code[:4]} {code[4:]} "}).status_code == 200
    res = post(friend, "/referral/redeem", {"code": code})
    assert res.status_code == 409 and res.json()["code"] == "referral_used"

    late = client_for(member("late@example.com", joined_days_ago=8))
    data = get(late, "/referral").json()
    assert (data["can_redeem"], data["redeem_until"]) == (False, None)
    res = post(late, "/referral/redeem", {"code": code})
    assert res.status_code == 409 and res.json()["code"] == "referral_expired"


def test_new_member_sees_until_when_a_code_can_be_entered(db, client_for, billing_on):
    newcomer = member("new@example.com")
    data = get(client_for(newcomer), "/referral").json()
    assert data["can_redeem"] is True
    until = newcomer.date_joined + timedelta(days=7)
    assert abs(at(data["redeem_until"]) - until) < timedelta(milliseconds=1)  # 응답은 밀리초까지


def test_guessing_codes_is_rate_limited(db, client_for, billing_on):
    guesser = client_for(member("guess@example.com"))
    for _ in range(10):
        assert post(guesser, "/referral/redeem", {"code": "ABCDEFGH"}).status_code == 404
    res = post(guesser, "/referral/redeem", {"code": "ABCDEFGH"})
    assert res.status_code == 429 and res.json()["code"] == "referral_rate_limited"


# --- 내보내기 -------------------------------------------------------------------


def test_export_lists_referrals_without_who_the_friends_are(user, client_for, billing_on, monkeypatch):
    monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda request: None)
    inviter = client_for(user)
    verify(inviter, "kim")
    code = code_of(inviter)
    friend, friend_client = join_with(client_for, code, "friend@example.com")
    verify(friend_client, "lee")
    data = inviter.post("/api/v1/me/export").json()["billing"]["referral"]
    assert data["code"] == code and data["redeemed"] is None
    assert [(r["status"], r["reward_days"]) for r in data["invited"]] == [("rewarded", 7)]
    assert "friend@example.com" not in json.dumps(data) and str(friend.pk) not in json.dumps(data)
    mine = friend_client.post("/api/v1/me/export").json()["billing"]["referral"]
    assert mine["redeemed"]["code"] == code and mine["redeemed"]["status"] == "rewarded"
