"""토스페이먼츠 웹훅(POST /api/v1/billing/webhook).

- 결제 상태 변경(PAYMENT_STATUS_CHANGED)만 다룬다. 본문을 믿지 않고, 장부에 있는 주문이면 토스 API로
  다시 조회한 결과로만 상태를 맞춘다(위조된 웹훅으로 결제를 완료시킬 수 없음).
- 서명 헤더(tosspayments-webhook-signature)가 오고 INTRO_TOSS_WEBHOOK_SECRET이 있으면 서명도 확인한다.
- 토스는 200이 아니면 다시 보낸다. 모르는 주문은 200으로 무시한다.
- 세션·CSRF가 없는 서버 간 호출이라 csrf_exempt이고, 장부(전역)로 주인을 찾은 뒤 owner_scope 안에서 바꾼다.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging

from django.conf import settings
from django.db import transaction
from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from intro.common import ratelimit
from intro.security.rls import owner_scope

from . import service
from .gateway import GatewayError, enabled, get_gateway
from .models import LedgerEntry

logger = logging.getLogger(__name__)


def _signature_ok(request: HttpRequest) -> bool:
    header = request.headers.get("tosspayments-webhook-signature", "")
    secret = settings.INTRO_TOSS_WEBHOOK_SECRET or ""
    if not header or not secret:
        return True  # 결제 상태 이벤트는 서명이 없을 수 있다 → 재조회로 검증
    sent_at = request.headers.get("tosspayments-webhook-transmission-time", "")
    message = f"{request.body.decode('utf-8', 'replace')}:{sent_at}".encode()
    digest = base64.b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).decode()
    candidates = [part.split(":", 1)[-1] for part in header.split(",")]
    return any(hmac.compare_digest(digest, c.strip()) for c in candidates)


@csrf_exempt
@require_POST
@transaction.non_atomic_requests
def toss_webhook(request: HttpRequest):
    if not enabled():
        return JsonResponse({"ok": True})
    ip = request.META.get("REMOTE_ADDR", "")
    if not ratelimit.hit(f"billing:webhook:{ip}", limit=600, window_seconds=60):
        return JsonResponse({"detail": "too many"}, status=429)
    if not _signature_ok(request):
        return JsonResponse({"detail": "bad signature"}, status=401)
    try:
        event = json.loads(request.body or b"{}")
    except ValueError:
        return JsonResponse({"detail": "bad json"}, status=400)
    if event.get("eventType") != "PAYMENT_STATUS_CHANGED":
        return JsonResponse({"ok": True})
    data = event.get("data") or {}
    order_id = str(data.get("orderId") or "")[:64]
    payment_key = str(data.get("paymentKey") or "")[:200]
    if not order_id or not payment_key:
        return JsonResponse({"ok": True})
    entry = LedgerEntry.objects.filter(order_id=order_id).first()
    if entry is None or entry.owner_id is None:
        return JsonResponse({"ok": True})
    if entry.payment_key and entry.payment_key != payment_key:
        return JsonResponse({"ok": True})
    try:
        result = get_gateway().get_payment(payment_key)
    except GatewayError as exc:
        logger.warning("웹훅 재조회 실패: %s", exc.code)
        return JsonResponse({"detail": "retry"}, status=502)
    if result.order_id != order_id:
        return JsonResponse({"ok": True})
    with owner_scope(entry.owner_id):
        service.reconcile(result, entry.owner_id)
    return JsonResponse({"ok": True})
