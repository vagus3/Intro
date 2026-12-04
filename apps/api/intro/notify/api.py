"""Web Push 구독 API. 모두 세션 로그인 + CSRF 검사를 거친다(intro.api의 인증 설정)."""

from django.conf import settings
from ninja import Router, Schema, Status
from ninja.errors import HttpError
from pydantic import Field

from intro.audit.service import record

from .models import PushSubscription
from .push import MAX_ENDPOINT_LENGTH, is_allowed_endpoint, push_enabled

router = Router(tags=["알림"])


class KeysIn(Schema):
    p256dh: str = Field(min_length=1, max_length=255)
    auth: str = Field(min_length=1, max_length=64)


class SubscriptionIn(Schema):
    endpoint: str = Field(min_length=1, max_length=MAX_ENDPOINT_LENGTH)
    keys: KeysIn


class EndpointIn(Schema):
    endpoint: str = Field(min_length=1, max_length=MAX_ENDPOINT_LENGTH)


@router.get("/config")
def push_config(request):
    if not push_enabled():
        raise HttpError(503, "푸시 알림이 아직 설정되지 않았어요.")
    return {"publicKey": settings.VAPID_PUBLIC_KEY}


@router.post("/subscriptions", response={201: dict})
def subscribe(request, payload: SubscriptionIn):
    if not is_allowed_endpoint(payload.endpoint):
        raise HttpError(422, "지원하지 않는 푸시 서비스 주소예요.")
    PushSubscription.objects.update_or_create(
        owner=request.user,
        endpoint=payload.endpoint,
        defaults={"p256dh": payload.keys.p256dh, "auth": payload.keys.auth},
    )
    record("notify.push.subscribe", actor=request.user, subject_id=request.user.pk)
    return Status(201, {"ok": True})


@router.post("/unsubscribe", response={204: None})
def unsubscribe(request, payload: EndpointIn):
    deleted, _ = PushSubscription.objects.filter(owner=request.user, endpoint=payload.endpoint).delete()
    if deleted:
        record("notify.push.unsubscribe", actor=request.user, subject_id=request.user.pk)
    return Status(204, None)
