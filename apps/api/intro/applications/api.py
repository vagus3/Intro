from uuid import UUID

from django.db.models import Count
from django.shortcuts import get_object_or_404
from ninja import Router, Status
from ninja.errors import HttpError

from intro import textrules
from intro.ai.pipeline import rule_kwargs
from intro.audit.service import record
from intro.openapi import CSRF_FAILED, INVALID_ID, TAG_APPLICATION, UNAUTHORIZED, docs

from .models import Answer, AnswerVersion, JobPosting, Question
from .schemas import (
    AnswerIn,
    AnswerOut,
    CountIn,
    CountOut,
    PostingDetail,
    PostingIn,
    PostingSummary,
    VersionOut,
)

router = Router()


def measure(text: str, rule: dict, limit_max: int | None, basis: str) -> tuple[dict, dict | None]:
    rule = rule_kwargs(rule)
    counts = textrules.count(text, **rule)
    status = textrules.check_limit(text, limit_max, basis=basis, **rule) if limit_max else None
    return counts, status


def _answer_out(answer: Answer, question: Question) -> dict:
    body = answer.body or ""
    counts, status = measure(body, question.count_rule, question.limit_max, question.limit_basis)
    return {
        "id": answer.id,
        "body": body,
        "counts": counts,
        "status": status,
        "cited_experience_ids": answer.cited_experience_ids,
        "updated_at": answer.updated_at,
    }


def _posting_detail(posting: JobPosting) -> dict:
    questions = list(posting.questions.select_related("answer"))
    return {
        "id": posting.id,
        "source": posting.source,
        "status": posting.status,
        "company": posting.company,
        "role": posting.role,
        "url": posting.url,
        "deadline": posting.deadline,
        "question_count": len(questions),
        "created_at": posting.created_at,
        "questions": [
            {
                "id": q.id,
                "order": q.order,
                "prompt": q.prompt,
                "limit_max": q.limit_max,
                "limit_basis": q.limit_basis,
                "count_rule": q.count_rule or {},
                "answer": _answer_out(q.answer, q),
            }
            for q in questions
        ],
    }


@router.post(
    "/textrules/count",
    response=CountOut,
    operation_id="countText",
    summary="글자수 확인",
    description=(
        "텍스트 하나의 글자수(공백 포함·제외), 바이트 수, 줄 수를 서버 기준으로 계산합니다. "
        "분량 제한(limit_max)을 보내면 초과 여부와 남은 글자 수도 돌려줍니다. 텍스트는 저장하지 않으며 "
        "50,000자 이하입니다."
    ),
    tags=[TAG_APPLICATION],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        (422, "텍스트가 50,000자를 넘거나 rule·limit_basis·limit_max 값이 허용 범위를 벗어남."),
    ),
)
def count_text(request, payload: CountIn):
    """에디터·확장 프로그램이 서버 기준 글자수를 확인할 때 쓰는 유틸리티."""
    counts, status = measure(payload.text, payload.rule.model_dump(), payload.limit_max, payload.limit_basis)
    return {"implementation": textrules.IMPLEMENTATION, "counts": counts, "status": status}


@router.get(
    "/postings",
    response=list[PostingSummary],
    operation_id="listPostings",
    summary="지원 공고 목록",
    description=(
        "내 지원 공고를 요약(회사, 직무, 상태, 마감, 문항 수)으로 돌려줍니다. 문항과 답변 본문은 포함하지 "
        "않습니다."
    ),
    tags=[TAG_APPLICATION],
    openapi_extra=docs(UNAUTHORIZED),
)
def list_postings(request):
    postings = JobPosting.objects.for_owner(request.user).annotate(question_count=Count("questions"))
    return [
        {
            "id": p.id,
            "source": p.source,
            "status": p.status,
            "company": p.company,
            "role": p.role,
            "deadline": p.deadline,
            "question_count": p.question_count,
            "created_at": p.created_at,
        }
        for p in postings
    ]


@router.post(
    "/postings",
    response={201: PostingDetail},
    operation_id="createPosting",
    summary="지원 공고 추가",
    description=(
        "회사·직무와 문항(최대 20개)을 받아 공고를 만듭니다. 문항마다 빈 답변이 함께 만들어지고 상태는 "
        "draft(작성 중)입니다. "
        "source는 saramin, jobkorea, wanted, incruit, company, mynavi, mynavi-tenshoku, rikunabi, doda, "
        "korec, other 중 하나이며 "
        "기본값은 other입니다. 회사·직무는 각 120자 이하입니다."
    ),
    tags=[TAG_APPLICATION],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        (422, "source가 허용 값이 아니거나 회사·직무·문항 규칙(문항 1~1000자, 분량 1~20000)에 맞지 않음."),
    ),
)
def create_posting(request, payload: PostingIn):
    if payload.source not in JobPosting.Source.values:
        raise HttpError(422, f"source는 {sorted(JobPosting.Source.values)} 중 하나여야 합니다.")
    posting = JobPosting(
        owner=request.user,
        source=payload.source,
        company=payload.company,
        role=payload.role,
        url=payload.url,
        deadline=payload.deadline,
    )
    posting.save()
    for order, q in enumerate(payload.questions):
        question = Question.objects.create(
            owner=request.user,
            posting=posting,
            order=order,
            prompt=q.prompt,
            limit_max=q.limit_max,
            limit_basis=q.limit_basis,
            count_rule=q.count_rule.model_dump(),
        )
        Answer.objects.create(owner=request.user, question=question)
    record(
        "applications.posting.create",
        actor=request.user,
        subject_id=request.user.pk,
        target=posting,
    )
    return Status(201, _posting_detail(posting))


@router.get(
    "/postings/{posting_id}",
    response=PostingDetail,
    operation_id="getPosting",
    summary="지원 공고 상세",
    description="공고 정보와 문항마다 답변 본문, 글자수 판정(분량 제한이 있으면 status)을 함께 돌려줍니다.",
    tags=[TAG_APPLICATION],
    openapi_extra=docs(UNAUTHORIZED, (404, "내 공고가 아니거나 없음."), INVALID_ID),
)
def get_posting(request, posting_id: UUID):
    posting = get_object_or_404(JobPosting.objects.for_owner(request.user), pk=posting_id)
    return _posting_detail(posting)


@router.put(
    "/answers/{answer_id}",
    response=AnswerOut,
    operation_id="saveAnswer",
    summary="답변 저장",
    description=(
        "답변 본문을 저장하고 글자수 판정을 함께 돌려줍니다. 본문은 20,000자 이하입니다. "
        "저장할 때마다 '직접 작성' 버전이 하나 추가됩니다. AI 초안은 사용자가 적용하기 전까지 답변에 "
        "반영되지 않습니다."
    ),
    tags=[TAG_APPLICATION],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        (404, "내 답변이 아니거나 없음."),
        (422, "본문이 20,000자를 넘음."),
        INVALID_ID,
    ),
)
def save_answer(request, answer_id: UUID, payload: AnswerIn):
    answer = get_object_or_404(
        Answer.objects.for_owner(request.user).select_related("question"), pk=answer_id
    )
    answer.body = payload.body
    answer.save()
    counts, status = measure(
        payload.body,
        answer.question.count_rule,
        answer.question.limit_max,
        answer.question.limit_basis,
    )
    AnswerVersion.objects.create(
        owner=request.user,
        answer=answer,
        source=AnswerVersion.Source.USER,
        body=payload.body,
        meta={"counts": counts},
    )
    return _answer_out(answer, answer.question)


@router.get(
    "/answers/{answer_id}/versions",
    response=list[VersionOut],
    operation_id="listAnswerVersions",
    summary="답변 버전 이력",
    description=(
        "답변의 버전 목록을 돌려줍니다. 각 항목은 출처(source), 저장 시각, 앞 60자 미리보기와 메타 정보를 "
        "담고, "
        "본문 전체는 주지 않습니다."
    ),
    tags=[TAG_APPLICATION],
    openapi_extra=docs(UNAUTHORIZED, (404, "내 답변이 아니거나 없음."), INVALID_ID),
)
def list_versions(request, answer_id: UUID):
    answer = get_object_or_404(Answer.objects.for_owner(request.user), pk=answer_id)
    return [
        {
            "id": v.id,
            "source": v.source,
            "created_at": v.created_at,
            "preview": (v.body or "")[:60],
            "meta": v.meta,
        }
        for v in answer.versions.all()
    ]
