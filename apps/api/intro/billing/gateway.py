"""결제 대행사 연결. 토스페이먼츠(실제)와 가짜(개발·테스트)가 같은 모양으로 동작한다.

- 시크릿 키는 서버에서만 쓴다(Authorization: Basic base64(secret + ":")).
- 일반 결제와 자동결제(빌링)는 토스에서 키 세트가 따로 발급된다. 빌링 키가 없으면 일반 키를 쓴다.
- 같은 요청을 다시 보내도 한 번만 처리되도록 Idempotency-Key를 붙인다.
- 응답에서 쓰는 필드만 Payment 모양으로 정리해 돌려준다. 카드 번호는 토스가 가린 값만 온다.
"""

from __future__ import annotations

import base64
import threading
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Protocol

import httpx
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

API_BASE = "https://api.tosspayments.com"


class GatewayError(Exception):
    """대행사가 거절했거나 연결하지 못했다. code는 토스 오류 코드(없으면 NETWORK)."""

    def __init__(self, code: str, message: str = "", status: int = 0) -> None:
        super().__init__(message or code)
        self.code = code
        self.message = message
        self.status = status


@dataclass
class PaymentResult:
    payment_key: str
    order_id: str
    status: str  # 토스 상태: DONE, CANCELED, PARTIAL_CANCELED, ABORTED, EXPIRED ...
    total_amount: int
    balance_amount: int
    method: str = ""
    easy_pay_provider: str = ""
    approved_at: datetime | None = None
    receipt_url: str = ""
    raw_cancels: list[dict] = field(default_factory=list)


@dataclass
class BillingKey:
    billing_key: str
    customer_key: str
    card_company: str = ""
    card_number: str = ""


class Gateway(Protocol):
    name: str

    def confirm(
        self, *, payment_key: str, order_id: str, amount: int, idempotency_key: str
    ) -> PaymentResult: ...
    def get_payment(self, payment_key: str) -> PaymentResult: ...
    def issue_billing_key(self, *, auth_key: str, customer_key: str) -> BillingKey: ...
    def charge_billing(
        self,
        *,
        billing_key: str,
        customer_key: str,
        amount: int,
        order_id: str,
        order_name: str,
        customer_email: str,
        idempotency_key: str,
    ) -> PaymentResult: ...
    def cancel(
        self, *, payment_key: str, reason: str, amount: int, idempotency_key: str
    ) -> PaymentResult: ...


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def to_result(data: dict[str, Any]) -> PaymentResult:
    easy = data.get("easyPay") or {}
    receipt = data.get("receipt") or {}
    return PaymentResult(
        payment_key=str(data.get("paymentKey") or ""),
        order_id=str(data.get("orderId") or ""),
        status=str(data.get("status") or ""),
        total_amount=int(data.get("totalAmount") or 0),
        balance_amount=int(data.get("balanceAmount") or 0),
        method=str(data.get("method") or ""),
        easy_pay_provider=str(easy.get("provider") or ""),
        approved_at=_parse_time(data.get("approvedAt")),
        receipt_url=str(receipt.get("url") or ""),
        raw_cancels=list(data.get("cancels") or []),
    )


class TossGateway:
    name = "toss"

    def __init__(
        self,
        *,
        secret_key: str,
        billing_secret_key: str | None = None,
        transport: httpx.BaseTransport | None = None,
        base_url: str = API_BASE,
    ) -> None:
        self.secret_key = secret_key
        self.billing_secret_key = billing_secret_key or secret_key
        self.transport = transport
        self.base_url = base_url

    def _request(
        self,
        method: str,
        path: str,
        *,
        secret: str,
        json: dict | None = None,
        idempotency_key: str | None = None,
        timeout: float = 30.0,
    ) -> dict[str, Any]:
        token = base64.b64encode(f"{secret}:".encode()).decode()
        headers = {"Authorization": f"Basic {token}", "Content-Type": "application/json"}
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        try:
            with httpx.Client(base_url=self.base_url, timeout=timeout, transport=self.transport) as client:
                response = client.request(method, path, json=json, headers=headers)
        except httpx.HTTPError as exc:
            raise GatewayError("NETWORK", "결제 대행사에 연결하지 못했어요.") from exc
        try:
            data = response.json()
        except ValueError:
            data = {}
        if response.status_code >= 400:
            raise GatewayError(
                str(data.get("code") or "UNKNOWN"), str(data.get("message") or ""), response.status_code
            )
        return data

    def confirm(self, *, payment_key: str, order_id: str, amount: int, idempotency_key: str) -> PaymentResult:
        data = self._request(
            "POST",
            "/v1/payments/confirm",
            secret=self.secret_key,
            json={"paymentKey": payment_key, "orderId": order_id, "amount": amount},
            idempotency_key=idempotency_key,
        )
        return to_result(data)

    def get_payment(self, payment_key: str) -> PaymentResult:
        return to_result(self._request("GET", f"/v1/payments/{payment_key}", secret=self.secret_key))

    def issue_billing_key(self, *, auth_key: str, customer_key: str) -> BillingKey:
        data = self._request(
            "POST",
            "/v1/billing/authorizations/issue",
            secret=self.billing_secret_key,
            json={"authKey": auth_key, "customerKey": customer_key},
        )
        card = data.get("card") or {}
        return BillingKey(
            billing_key=str(data.get("billingKey") or ""),
            customer_key=str(data.get("customerKey") or customer_key),
            card_company=str(data.get("cardCompany") or card.get("issuerCode") or ""),
            card_number=str(data.get("cardNumber") or card.get("number") or ""),
        )

    def charge_billing(
        self,
        *,
        billing_key: str,
        customer_key: str,
        amount: int,
        order_id: str,
        order_name: str,
        customer_email: str,
        idempotency_key: str,
    ) -> PaymentResult:
        body = {"customerKey": customer_key, "amount": amount, "orderId": order_id, "orderName": order_name}
        if customer_email:
            body["customerEmail"] = customer_email
        data = self._request(
            "POST",
            f"/v1/billing/{billing_key}",
            secret=self.billing_secret_key,
            json=body,
            idempotency_key=idempotency_key,
            timeout=65.0,  # 자동결제 승인은 최대 60초 걸릴 수 있다
        )
        return to_result(data)

    def cancel(self, *, payment_key: str, reason: str, amount: int, idempotency_key: str) -> PaymentResult:
        data = self._request(
            "POST",
            f"/v1/payments/{payment_key}/cancel",
            secret=self.secret_key,
            json={"cancelReason": reason[:200], "cancelAmount": amount},
            idempotency_key=idempotency_key,
        )
        return to_result(data)


class FakeGateway:
    """개발·테스트용. 실제 돈이 오가지 않는다.

    paymentKey 규칙(웹의 가짜 결제창이 만든다): fake_<수단>_<무작위>.
    수단: card, kakaopay, naverpay, payco, tosspay.
    'decline'이 들어간 paymentKey·빌링키는 거절한다. 같은 Idempotency-Key로 다시 부르면 처음 결과를 돌려준다.
    """

    name = "fake"
    EASY = {"kakaopay": "카카오페이", "naverpay": "네이버페이", "payco": "페이코", "tosspay": "토스페이"}

    def __init__(self) -> None:
        self.payments: dict[str, dict[str, Any]] = {}
        self.billing_keys: dict[str, BillingKey] = {}
        self.idempotent: dict[str, PaymentResult] = {}
        self.calls: list[tuple[str, dict]] = []
        self._lock = threading.Lock()

    def _now(self) -> str:
        return datetime.now(UTC).isoformat()

    def _store(self, payment_key: str, order_id: str, amount: int, method: str, provider: str) -> dict:
        data = {
            "paymentKey": payment_key,
            "orderId": order_id,
            "status": "DONE",
            "totalAmount": amount,
            "balanceAmount": amount,
            "method": method,
            "approvedAt": self._now(),
            "easyPay": {"provider": provider} if provider else None,
            "receipt": {"url": f"https://example.invalid/receipt/{payment_key}"},
            "cancels": [],
        }
        self.payments[payment_key] = data
        return data

    def confirm(self, *, payment_key: str, order_id: str, amount: int, idempotency_key: str) -> PaymentResult:
        with self._lock:
            self.calls.append(
                ("confirm", {"payment_key": payment_key, "order_id": order_id, "amount": amount})
            )
            if idempotency_key in self.idempotent:
                return self.idempotent[idempotency_key]
            if "decline" in payment_key:
                raise GatewayError("REJECT_CARD_PAYMENT", "카드사에서 결제를 거절했어요.", 400)
            existing = self.payments.get(payment_key)
            if existing and existing["orderId"] != order_id:
                raise GatewayError("NOT_FOUND_PAYMENT_SESSION", "결제 정보를 찾지 못했어요.", 404)
            parts = payment_key.split("_")
            kind = parts[1] if len(parts) > 2 else "card"
            provider = self.EASY.get(kind, "")
            data = self._store(payment_key, order_id, amount, "간편결제" if provider else "카드", provider)
            result = to_result(data)
            self.idempotent[idempotency_key] = result
            return result

    def get_payment(self, payment_key: str) -> PaymentResult:
        data = self.payments.get(payment_key)
        if not data:
            raise GatewayError("NOT_FOUND_PAYMENT", "결제를 찾지 못했어요.", 404)
        return to_result(data)

    def issue_billing_key(self, *, auth_key: str, customer_key: str) -> BillingKey:
        self.calls.append(("issue_billing_key", {"auth_key": auth_key, "customer_key": customer_key}))
        if "decline" in auth_key and "decline-charge" not in auth_key:
            raise GatewayError("INVALID_CARD_COMPANY", "카드를 등록하지 못했어요.", 400)
        key = BillingKey(
            billing_key=f"fake_bk_{uuid.uuid4().hex}",
            customer_key=customer_key,
            card_company="신한",
            card_number="4330****",
        )
        if "decline-charge" in auth_key:
            key.billing_key = "fake_bk_decline_" + uuid.uuid4().hex
        self.billing_keys[key.billing_key] = key
        return key

    def charge_billing(
        self,
        *,
        billing_key: str,
        customer_key: str,
        amount: int,
        order_id: str,
        order_name: str,
        customer_email: str,
        idempotency_key: str,
    ) -> PaymentResult:
        with self._lock:
            self.calls.append(
                ("charge_billing", {"billing_key": billing_key, "amount": amount, "order_id": order_id})
            )
            if idempotency_key in self.idempotent:
                return self.idempotent[idempotency_key]
            if "stopped" in billing_key:
                raise GatewayError("INVALID_STOPPED_CARD", "정지된 카드 입니다.", 400)
            if "decline" in billing_key:
                raise GatewayError("REJECT_CARD_PAYMENT", "잔액이 부족하거나 카드사가 거절했어요.", 400)
            data = self._store(f"fake_billing_{uuid.uuid4().hex}", order_id, amount, "카드", "")
            result = to_result(data)
            self.idempotent[idempotency_key] = result
            return result

    def cancel(self, *, payment_key: str, reason: str, amount: int, idempotency_key: str) -> PaymentResult:
        with self._lock:
            self.calls.append(("cancel", {"payment_key": payment_key, "amount": amount}))
            if idempotency_key in self.idempotent:
                return self.idempotent[idempotency_key]
            data = self.payments.get(payment_key)
            if not data:
                raise GatewayError("NOT_FOUND_PAYMENT", "결제를 찾지 못했어요.", 404)
            if amount > data["balanceAmount"]:
                raise GatewayError("NOT_CANCELABLE_AMOUNT", "환불할 수 있는 금액을 넘었어요.", 400)
            data["balanceAmount"] -= amount
            data["status"] = "CANCELED" if data["balanceAmount"] == 0 else "PARTIAL_CANCELED"
            data["cancels"].append(
                {
                    "cancelAmount": amount,
                    "cancelReason": reason,
                    "cancelStatus": "DONE",
                    "canceledAt": self._now(),
                }
            )
            result = to_result(data)
            self.idempotent[idempotency_key] = result
            return result


def provider_name() -> str:
    return (settings.INTRO_BILLING_PROVIDER or "off").lower()


def enabled() -> bool:
    return provider_name() in ("toss", "fake")


@lru_cache(maxsize=1)
def get_gateway() -> Gateway:
    kind = provider_name()
    if kind == "toss":
        if not settings.INTRO_TOSS_SECRET_KEY:
            raise ImproperlyConfigured("INTRO_TOSS_SECRET_KEY를 설정하세요.")
        return TossGateway(
            secret_key=settings.INTRO_TOSS_SECRET_KEY,
            billing_secret_key=settings.INTRO_TOSS_BILLING_SECRET_KEY or None,
        )
    if kind == "fake":
        if not (settings.DEBUG or getattr(settings, "TESTING", False)):
            raise ImproperlyConfigured("가짜 결제는 개발·테스트에서만 켤 수 있어요.")
        return FakeGateway()
    raise ImproperlyConfigured("결제가 꺼져 있어요(INTRO_BILLING_PROVIDER=off).")


def client_keys() -> dict[str, str]:
    """브라우저에 보낼 수 있는 키(클라이언트 키)만."""
    kind = provider_name()
    if kind == "toss":
        return {
            "payment": settings.INTRO_TOSS_CLIENT_KEY or "",
            "billing": settings.INTRO_TOSS_BILLING_CLIENT_KEY or settings.INTRO_TOSS_CLIENT_KEY or "",
        }
    return {"payment": "", "billing": ""}
