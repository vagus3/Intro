"""Web Push 구독 API. 모두 세션 로그인 + CSRF 검사를 거친다(intro.api의 인증 설정)."""

from django.conf import settings
from ninja import Router, Schema, Status
from ninja.errors import HttpError
from pydantic import Field

from intro.audit.service import record
from intro.openapi import CSRF_FAILED, TAG_PUSH, UNAUTHORIZED, docs

from .models import PushSubscription
from .push import MAX_ENDPOINT_LENGTH, is_allowed_endpoint, push_enabled

router = Router()


class KeysIn(Schema):
    p256dh: str = Field(min_length=1, max_length=255)
    auth: str = Field(min_length=1, max_length=64)


class SubscriptionIn(Schema):
    endpoint: str = Field(min_length=1, max_length=MAX_ENDPOINT_LENGTH)
    keys: KeysIn


class EndpointIn(Schema):
    endpoint: str = Field(min_length=1, max_length=MAX_ENDPOINT_LENGTH)


@router.get(
    "/config",
    operation_id="getPushConfig",
    summary="푸시 공개 키",
    description=(
        "웹 푸시 구독에 쓰는 VAPID 공개 키(publicKey)를 돌려줍니다. 서버에 푸시 키가 없으면 503입니다."
    ),
    tags=[TAG_PUSH],
    openapi_extra=docs(
        UNAUTHORIZED,
        (503, '푸시 키가 설정되지 않음. 본문 `{"detail": "푸시 알림이 아직 설정되지 않았어요."}`.'),
    ),
)
def push_config(request):
    if not push_enabled():
        raise HttpError(503, "푸시 알림이 아직 설정되지 않았어요.")
    return {"publicKey": settings.VAPID_PUBLIC_KEY}


@router.post(
    "/subscriptions",
    response={201: dict},
    operation_id="subscribePush",
    summary="푸시 구독 등록",
    description=(
        "브라우저가 만든 구독의 endpoint와 키(p256dh, auth)를 저장합니다. endpoint는 https이고 2048자 "
        "이하이며 "
        "허용된 푸시 서비스 주소여야 합니다. 같은 endpoint를 다시 보내면 키가 갱신됩니다. 성공하면 201과 "
        '{"ok": true}입니다.'
    ),
    tags=[TAG_PUSH],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        (422, "지원하지 않는 푸시 서비스 주소이거나 키·endpoint 길이 규칙에 맞지 않음."),
    ),
)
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


@router.post(
    "/unsubscribe",
    response={204: None},
    operation_id="unsubscribePush",
    summary="푸시 구독 해제",
    description="endpoint에 해당하는 구독을 지웁니다. 해당 구독이 없어도 204를 돌려줍니다.",
    tags=[TAG_PUSH],
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, (422, "endpoint가 비어 있거나 2048자를 넘음.")),
)
def unsubscribe(request, payload: EndpointIn):
    deleted, _ = PushSubscription.objects.filter(owner=request.user, endpoint=payload.endpoint).delete()
    if deleted:
        record("notify.push.unsubscribe", actor=request.user, subject_id=request.user.pk)
    return Status(204, None)
