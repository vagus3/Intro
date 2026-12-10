"""고객센터 문의 API. 모든 엔드포인트는 로그인한 본인 문의만 다룬다(다른 사용자의 문의는 404).

POST   /api/v1/support/inquiries           → 201 InquiryOut (레이트 리밋: 시간당 5건, 하루 20건)
GET    /api/v1/support/inquiries           → 최신순 최대 50건
GET    /api/v1/support/inquiries/{id}      → InquiryOut
DELETE /api/v1/support/inquiries/{id}      → 204

- answer는 답변 완료(answered)일 때만 내려간다. 운영자가 쓰다 만 답은 새지 않는다.
- 감사 기록 meta에는 분류와 글자 수만 남기고, 제목·내용은 넣지 않는다.
"""

from __future__ import annotations

from functools import partial
from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Status
from ninja.errors import HttpError

from intro.audit.service import record
from intro.common import ratelimit

from .models import Inquiry
from .notify import notify_new_inquiry
from .schemas import InquiryIn, InquiryOut

router = Router(tags=["고객센터"])

HOURLY_LIMIT = 5
DAILY_LIMIT = 20
LIST_LIMIT = 50


@router.post(
    "/inquiries",
    response={201: InquiryOut},
    summary="고객 문의 보내기",
    description=(
        "로그인한 계정의 고객 문의를 접수해요. 제목은 1~100자, 내용은 10~3,000자이며 "
        "계정당 시간당 5건, 하루 20건을 넘기면 429를 돌려줘요. 접수된 문의는 운영자가 읽고 답변할 수 있어요."
    ),
    operation_id="createInquiry",
)
def create_inquiry(request, payload: InquiryIn):
    user = request.user
    if not (
        ratelimit.hit(f"support:h:{user.pk}", limit=HOURLY_LIMIT, window_seconds=3600)
        and ratelimit.hit(f"support:d:{user.pk}", limit=DAILY_LIMIT, window_seconds=86400)
    ):
        raise HttpError(429, "문의를 너무 자주 보냈어요. 잠시 후 다시 보내 주세요.")

    inquiry = Inquiry.objects.create(
        owner=user,
        category=payload.category,
        subject=payload.subject,
        body=payload.body,
        lang=payload.lang,
    )
    record(
        "support.inquiry.create",
        actor=user,
        subject_id=user.pk,
        target=inquiry,
        meta={"category": inquiry.category, "chars": len(inquiry.body)},
    )
    transaction.on_commit(partial(notify_new_inquiry, inquiry.pk, inquiry.category, inquiry.created_at))
    return Status(201, inquiry)


@router.get(
    "/inquiries",
    response=list[InquiryOut],
    summary="내 문의 목록",
    description="내가 보낸 문의를 최신순으로 최대 50건 돌려줘요. 다른 사용자의 문의는 포함되지 않아요.",
    operation_id="listInquiries",
)
def list_inquiries(request):
    return Inquiry.objects.for_owner(request.user).order_by("-created_at")[:LIST_LIMIT]


@router.get(
    "/inquiries/{inquiry_id}",
    response=InquiryOut,
    summary="내 문의 상세",
    description="내가 보낸 문의 한 건을 돌려줘요. 다른 사용자의 문의이거나 없는 id이면 404예요.",
    operation_id="getInquiry",
)
def get_inquiry(request, inquiry_id: UUID):
    return get_object_or_404(Inquiry.objects.for_owner(request.user), pk=inquiry_id)


@router.delete(
    "/inquiries/{inquiry_id}",
    response={204: None},
    summary="내 문의 삭제",
    description=(
        "내가 보낸 문의와 답변을 바로 지우고 204를 돌려줘요. 되돌릴 수 없어요. "
        "다른 사용자의 문의이거나 없는 id이면 404예요."
    ),
    operation_id="deleteInquiry",
)
def delete_inquiry(request, inquiry_id: UUID):
    user = request.user
    inquiry = get_object_or_404(Inquiry.objects.for_owner(user), pk=inquiry_id)
    record("support.inquiry.delete", actor=user, subject_id=user.pk, target=inquiry)
    inquiry.delete()
    return Status(204, None)
