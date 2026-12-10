"""요금제 카탈로그. 값은 plans.json 한 곳에 두고, 웹(apps/web/src/lib/plans.json)과 같은지 테스트로 대조한다.

금액은 언제나 서버가 이 표로 정한다. 브라우저가 보낸 금액은 믿지 않는다.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import cache
from pathlib import Path

CATALOG_PATH = Path(__file__).with_name("plans.json")
PLAN_IDS = ("free", "lite", "frontier")
PAID_PLAN_IDS = ("lite", "frontier")
PERIODS = ("month", "quarter")


@dataclass(frozen=True)
class Plan:
    id: str
    name: str
    price: dict[str, int]
    tier: str
    limits: dict[str, int]

    def amount(self, period: str) -> int:
        return self.price[period]


@cache
def catalog() -> dict:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


@cache
def plans() -> dict[str, Plan]:
    return {
        item["id"]: Plan(
            id=item["id"], name=item["name"], price=item["price"], tier=item["tier"], limits=item["limits"]
        )
        for item in catalog()["plans"]
    }


def plan(plan_id: str) -> Plan:
    return plans()[plan_id]


def period_days(period: str) -> int:
    return catalog()["periods"][period]["days"]


def period_months(period: str) -> int:
    return catalog()["periods"][period]["months"]


def order_name(plan_id: str, period: str) -> str:
    label = "1개월" if period == "month" else "3개월"
    return f"intro {plan(plan_id).name} {label}"


def trial() -> dict:
    return catalog()["trial"]


def referral() -> dict:
    """친구 초대: 친구 한 명마다 더하는 일수(days), 가입하고 코드를 입력할 수 있는 날 수(redeem_days)."""
    return catalog()["referral"]


def refund_days() -> int:
    return catalog()["refund_days"]


def minimum_age() -> int:
    return catalog()["minimum_age"]
