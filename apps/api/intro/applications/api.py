from uuid import UUID

from django.db.models import Count
from django.shortcuts import get_object_or_404
from ninja import Router, Status
from ninja.errors import HttpError

from intro import textrules
from intro.ai.pipeline import rule_kwargs
from intro.audit.service import record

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

router = Router(tags=["지원서"])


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


@router.post("/textrules/count", response=CountOut)
def count_text(request, payload: CountIn):
    """에디터·확장 프로그램이 서버 기준 글자수를 확인할 때 쓰는 유틸리티."""
    counts, status = measure(payload.text, payload.rule.model_dump(), payload.limit_max, payload.limit_basis)
    return {"implementation": textrules.IMPLEMENTATION, "counts": counts, "status": status}


@router.get("/postings", response=list[PostingSummary])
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


@router.post("/postings", response={201: PostingDetail})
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


@router.get("/postings/{posting_id}", response=PostingDetail)
def get_posting(request, posting_id: UUID):
    posting = get_object_or_404(JobPosting.objects.for_owner(request.user), pk=posting_id)
    return _posting_detail(posting)


@router.put("/answers/{answer_id}", response=AnswerOut)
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


@router.get("/answers/{answer_id}/versions", response=list[VersionOut])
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
