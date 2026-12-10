"""새 고객 문의 알림 메일. 메일에는 문의 번호와 분류만 넣는다(ADR-0008).

console 백엔드는 메일 전체를 stdout에 찍으므로, 제목과 내용은 메일 어디에도 넣지 않는다.
"""

from __future__ import annotations

import logging
from datetime import datetime
from uuid import UUID

from django.conf import settings
from django.core.mail import EmailMessage
from django.utils import timezone

from .models import Inquiry

logger = logging.getLogger(__name__)


def notify_new_inquiry(inquiry_id: UUID, category: str, created_at: datetime) -> None:
    """운영자에게 새 문의가 왔다는 메일을 보낸다. INTRO_SUPPORT_EMAIL이 비면 보내지 않는다."""
    to = settings.INTRO_SUPPORT_EMAIL
    if not to:
        return
    label = Inquiry.Category(category).label
    body = "\n".join(
        [
            "새 고객 문의가 접수됐어요.",
            f"문의 번호: {inquiry_id}",
            f"분류: {label}",
            f"접수 시각: {timezone.localtime(created_at):%Y-%m-%d %H:%M}",
            "",
            "제목과 내용은 메일에 넣지 않아요. 관리자 화면의 고객센터 › 문의에서 확인하세요.",
        ]
    )
    try:
        EmailMessage(subject=f"[intro] 새 고객 문의 ({label})", body=body, to=[to]).send(using="default")
    except Exception as exc:
        # 본문과 traceback은 남기지 않는다. 예외 종류만 기록한다.
        logger.warning(
            "고객 문의 알림 메일을 보내지 못했습니다(문의 %s, %s).", inquiry_id, type(exc).__name__
        )
