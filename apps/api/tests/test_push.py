"""Web Push: 구독 주소 검증(SSRF 방지), 구독 저장·취소, 기기별 발송과 만료 정리, 작업 완료 알림."""

import json
from unittest import mock

import pytest
from asgiref.sync import async_to_sync
from django.test import AsyncClient, override_settings
from pywebpush import WebPushException

from intro.applications.stream import GENERATION_DONE
from intro.notify.models import PushSubscription
from intro.notify.push import is_allowed_endpoint, send_to_owner
from intro.security.rls import owner_scope

FCM = "https://fcm.googleapis.com/fcm/send/abc123"
KEYS = {"p256dh": "BPubKeyForTest", "auth": "authSecretForTest"}


def add_device(owner, endpoint=FCM):
    with owner_scope(owner.pk):  # PostgreSQL에서는 RLS 때문에 소유자 컨텍스트 안에서만 쓸 수 있다
        return PushSubscription.objects.create(owner=owner, endpoint=endpoint, **KEYS)


def endpoints_of(owner) -> list[str]:
    with owner_scope(owner.pk):
        return list(PushSubscription.objects.filter(owner=owner).values_list("endpoint", flat=True))


@pytest.fixture
def vapid():
    with override_settings(VAPID_PUBLIC_KEY="PUBLIC", VAPID_PRIVATE_KEY="PRIVATE"):
        yield


def test_only_known_push_services_are_allowed():
    assert is_allowed_endpoint(FCM)
    assert is_allowed_endpoint("https://updates.push.services.mozilla.com/wpush/v2/x")
    assert is_allowed_endpoint("https://web.push.apple.com/abc")
    assert is_allowed_endpoint("https://wns2-pch2p.notify.windows.com/w/?token=x")
    # 내부 주소, 평문 http, 다른 도메인에 붙인 이름, 비표준 포트는 모두 거부
    for bad in [
        "https://169.254.169.254/latest/meta-data",
        "https://localhost/push",
        "http://fcm.googleapis.com/fcm/send/abc",
        "https://fcm.googleapis.com.evil.example/x",
        "https://evil.example/fcm.googleapis.com",
        "https://fcm.googleapis.com:8443/x",
        "https://fcm.googleapis.com:abc/x",
    ]:
        assert not is_allowed_endpoint(bad), bad


def test_config_is_unavailable_until_vapid_keys_are_set(user, client_for):
    with override_settings(VAPID_PUBLIC_KEY=None, VAPID_PRIVATE_KEY=None):
        res = client_for(user).get("/api/v1/push/config")
    assert res.status_code == 503


def test_config_returns_public_key_only(user, client_for, vapid):
    res = client_for(user).get("/api/v1/push/config")
    assert res.status_code == 200
    assert res.json() == {"publicKey": "PUBLIC"}  # 개인키는 응답에 없어야 한다


def test_subscribe_stores_one_row_per_device(user, client_for, vapid):
    c = client_for(user)
    body = json.dumps({"endpoint": FCM, "keys": KEYS})
    assert c.post("/api/v1/push/subscriptions", body, content_type="application/json").status_code == 201
    assert c.post("/api/v1/push/subscriptions", body, content_type="application/json").status_code == 201
    assert endpoints_of(user) == [FCM]


def test_subscribe_rejects_unknown_endpoint(user, client_for, vapid):
    body = json.dumps({"endpoint": "https://169.254.169.254/x", "keys": KEYS})
    res = client_for(user).post("/api/v1/push/subscriptions", body, content_type="application/json")
    assert res.status_code == 422
    assert endpoints_of(user) == []


def test_subscribe_requires_login(client, vapid, db):
    body = json.dumps({"endpoint": FCM, "keys": KEYS})
    res = client.post("/api/v1/push/subscriptions", body, content_type="application/json")
    assert res.status_code == 401


def test_unsubscribe_removes_only_own_device(user, other_user, client_for, vapid):
    add_device(user)
    add_device(other_user)
    res = client_for(user).post(
        "/api/v1/push/unsubscribe", json.dumps({"endpoint": FCM}), content_type="application/json"
    )
    assert res.status_code == 204
    assert endpoints_of(user) == []
    assert endpoints_of(other_user) == [FCM]


def test_send_reaches_every_device_and_drops_expired_ones(user, vapid):
    add_device(user)
    add_device(user, "https://web.push.apple.com/gone")

    def fake_webpush(subscription_info, data, **kwargs):
        if "gone" in subscription_info["endpoint"]:
            response = mock.Mock(status_code=410)
            raise WebPushException("expired", response=response)
        return "ok"

    with mock.patch("intro.notify.push.webpush", side_effect=fake_webpush) as sender:
        sent = send_to_owner(user.pk, GENERATION_DONE)

    assert sent == 1
    assert sender.call_count == 2
    payload = json.loads(sender.call_args_list[0].kwargs["data"])
    assert payload == GENERATION_DONE  # 작성 내용이 아닌 안내 문구만 나간다
    assert endpoints_of(user) == [FCM]


def test_send_is_skipped_without_keys(user):
    add_device(user)
    with (
        override_settings(VAPID_PUBLIC_KEY=None, VAPID_PRIVATE_KEY=None),
        mock.patch("intro.notify.push.webpush") as sender,
    ):
        assert send_to_owner(user.pk, GENERATION_DONE) == 0
    sender.assert_not_called()


def test_generation_finish_sends_push_to_owner(user, answer, vapid):
    from intro.applications import stream

    client = AsyncClient()
    client.force_login(user)
    notify = mock.AsyncMock()

    async def run():
        res = await client.post(
            f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
        )
        async for _ in res.streaming_content:
            pass

    with mock.patch.object(stream, "notify_owner", notify):
        async_to_sync(run)()

    notify.assert_awaited_once_with(user.pk, GENERATION_DONE)


def test_generation_survives_client_disconnect(user, answer, vapid):
    """화면을 떠나(연결 종료) 생성 응답을 끝까지 받지 못해도 초안은 저장되고 알림이 간다."""
    import asyncio

    from asgiref.sync import sync_to_async

    from intro.applications import stream
    from intro.applications.models import AnswerVersion
    from intro.security.rls import owner_scope

    client = AsyncClient()
    client.force_login(user)
    notify = mock.AsyncMock()

    def saved_versions() -> int:
        with owner_scope(user.pk):
            return AnswerVersion.objects.filter(answer_id=answer.id, source="ai").count()

    async def run():
        res = await client.post(
            f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
        )
        stream_iter = res.streaming_content.__aiter__()
        await stream_iter.__anext__()  # 첫 조각만 받고
        await res.streaming_content.aclose() if hasattr(res.streaming_content, "aclose") else None
        for _ in range(200):  # 백그라운드 작업이 끝날 때까지 기다린다
            if await sync_to_async(saved_versions)():
                return True
            await asyncio.sleep(0.05)
        return False

    with mock.patch.object(stream, "notify_owner", notify):
        assert async_to_sync(run)() is True
    notify.assert_awaited_once_with(user.pk, GENERATION_DONE)
