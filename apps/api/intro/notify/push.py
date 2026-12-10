"""Web Push 발송.

- 보내는 곳은 브라우저 푸시 서비스(Google·Mozilla·Apple·Microsoft)로 제한한다.
  구독 주소는 사용자가 보내온 값이라, 제한이 없으면 서버가 내부 주소를 두드리는 SSRF가 된다.
- 알림 본문에는 작성 내용을 넣지 않는다. 제목과 짧은 안내, 열 경로만 보낸다.
- 404·410(구독 만료)을 받으면 그 구독은 지운다.
"""

from __future__ import annotations

import json
import logging
from urllib.parse import urlsplit
from uuid import UUID

from asgiref.sync import sync_to_async
from django.conf import settings
from pywebpush import WebPushException, webpush

from intro.security.rls import owner_scope

from .models import PushSubscription

logger = logging.getLogger(__name__)

ALLOWED_PUSH_HOSTS = (
    "fcm.googleapis.com",  # Chrome, Edge, Android
    "updates.push.services.mozilla.com",  # Firefox
    "push.apple.com",  # Safari (iOS 16.4+ 홈 화면 설치 후)
    "notify.windows.com",  # Windows 푸시 서비스
)
MAX_ENDPOINT_LENGTH = 2048


def is_allowed_endpoint(endpoint: str) -> bool:
    if len(endpoint) > MAX_ENDPOINT_LENGTH:
        return False
    try:
        parts = urlsplit(endpoint)
        port = parts.port  # 잘못된 포트 문자열이면 ValueError
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or port not in (None, 443) or not host:
        return False
    return any(host == allowed or host.endswith("." + allowed) for allowed in ALLOWED_PUSH_HOSTS)


def push_enabled() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def send_to_owner(owner_id: UUID, payload: dict) -> int:
    """소유자의 모든 구독 기기에 보낸다. 보낸 기기 수를 돌려준다(동기 함수)."""
    if not push_enabled():
        return 0
    body = json.dumps(payload, ensure_ascii=False)
    sent = 0
    with owner_scope(owner_id):
        subscriptions = list(PushSubscription.objects.filter(owner_id=owner_id))
        for sub in subscriptions:
            try:
                webpush(
                    subscription_info={
                        "endpoint": sub.endpoint,
                        "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                    },
                    data=body,
                    vapid_private_key=settings.VAPID_PRIVATE_KEY,
                    vapid_claims={"sub": settings.VAPID_SUBJECT},
                    ttl=3600,
                    timeout=10,
                )
                sent += 1
            except WebPushException as exc:
                status = getattr(exc.response, "status_code", None)
                if status in (404, 410):  # 구독이 만료되었거나 취소됨
                    sub.delete()
                else:
                    logger.warning("푸시 전송 실패 status=%s", status)
    return sent


async def notify_owner(owner_id: UUID, payload: dict) -> None:
    """작업 완료 같은 이벤트에서 부르는 비동기 래퍼. 실패해도 작업 결과에는 영향을 주지 않는다."""
    try:
        await sync_to_async(send_to_owner)(owner_id, payload)
    except Exception:
        logger.exception("푸시 알림 처리 중 오류")
