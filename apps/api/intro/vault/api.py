from uuid import UUID

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Status
from ninja.errors import HttpError

from intro.audit.service import record
from intro.common import ratelimit

from .models import Experience, ResumeDocument
from .resume import clean_document
from .schemas import (
    ExperienceIn,
    ExperienceOut,
    ExperiencePatch,
    ResumeDocIn,
    ResumeDocOut,
)

router = Router(tags=["경험 보관함"])

MAX_DOCUMENT_BYTES = 512 * 1024
SAVE_LIMIT_PER_MINUTE = 120


def _validate_kind(kind: str) -> None:
    if kind not in Experience.Kind.values:
        raise HttpError(422, f"kind는 {sorted(Experience.Kind.values)} 중 하나여야 합니다.")


@router.get("/experiences", response=list[ExperienceOut])
def list_experiences(request):
    return list(Experience.objects.for_owner(request.user))


@router.post("/experiences", response={201: ExperienceOut})
def create_experience(request, payload: ExperienceIn):
    _validate_kind(payload.kind)
    exp = Experience(
        owner=request.user,
        kind=payload.kind,
        title=payload.title,
        star=payload.star.model_dump(),
        tags=payload.tags,
        started_on=payload.started_on,
        ended_on=payload.ended_on,
    )
    exp.save()
    record("vault.experience.create", actor=request.user, subject_id=request.user.pk, target=exp)
    return Status(201, exp)


@router.get("/experiences/{exp_id}", response=ExperienceOut)
def get_experience(request, exp_id: UUID):
    # for_owner + RLS 이중 방어: 남의 ID를 넣으면 403이 아니라 404(존재 여부도 숨김)
    return get_object_or_404(Experience.objects.for_owner(request.user), pk=exp_id)


@router.patch("/experiences/{exp_id}", response=ExperienceOut)
def update_experience(request, exp_id: UUID, payload: ExperiencePatch):
    exp = get_object_or_404(Experience.objects.for_owner(request.user), pk=exp_id)
    data = payload.model_dump(exclude_unset=True)
    if "kind" in data:
        _validate_kind(data["kind"])
    for field, value in data.items():
        setattr(exp, field, value)
    exp.save()
    record("vault.experience.update", actor=request.user, subject_id=request.user.pk, target=exp)
    return exp


@router.delete("/experiences/{exp_id}", response={204: None})
def delete_experience(request, exp_id: UUID):
    exp = get_object_or_404(Experience.objects.for_owner(request.user), pk=exp_id)
    record("vault.experience.delete", actor=request.user, subject_id=request.user.pk, target=exp)
    exp.delete()
    return Status(204, None)


# --- 이력서 문서 (한국어 원본 "source", 일본어판 "ja") ------------------------


def _resume_kind(kind: str) -> str:
    if kind not in ResumeDocument.Kind.values:
        raise HttpError(404, "Not Found")
    return kind


def _check_owner(request) -> None:
    """다른 탭에서 다른 계정으로 로그인했을 때 남의 계정에 쓰는 것을 막는다(헤더는 선택)."""
    claimed = request.headers.get("X-Intro-Owner")
    if claimed is not None and claimed != str(request.user.pk):
        raise HttpError(401, "owner_mismatch")


def _document_out(kind: str, doc: ResumeDocument | None) -> dict:
    if doc is None:
        return {"kind": kind, "version": 0, "data": None, "updated_at": None}
    return {"kind": kind, "version": doc.version, "data": doc.data, "updated_at": doc.updated_at}


@router.get("/resume/{kind}", response=ResumeDocOut)
def get_resume(request, kind: str):
    _resume_kind(kind)
    _check_owner(request)
    doc = ResumeDocument.objects.for_owner(request.user).filter(kind=kind).first()
    return _document_out(kind, doc)


@router.put("/resume/{kind}", response=ResumeDocOut)
def put_resume(request, kind: str, payload: ResumeDocIn):
    _resume_kind(kind)
    _check_owner(request)
    if len(request.body) > MAX_DOCUMENT_BYTES:
        raise HttpError(413, "이력서가 너무 커요.")
    user = request.user
    if not ratelimit.hit(f"resume:{user.pk}", limit=SAVE_LIMIT_PER_MINUTE, window_seconds=60):
        raise HttpError(429, "저장 요청이 너무 많아요. 잠시 후 다시 시도하세요.")
    data = clean_document(kind, payload.data)

    with transaction.atomic():
        # 같은 문서에 대한 동시 저장은 한 번에 하나만 통과한다.
        doc = ResumeDocument.objects.for_owner(user).select_for_update().filter(kind=kind).first()
        if doc is None:
            if payload.version != 0:
                raise HttpError(409, "version_conflict")
            try:
                with transaction.atomic():
                    doc = ResumeDocument(owner=user, kind=kind, version=1, data=data)
                    doc.save()
            except IntegrityError as exc:
                raise HttpError(409, "version_conflict") from exc
            record("vault.resume.create", actor=user, subject_id=user.pk, target=doc, meta={"kind": kind})
        else:
            if payload.version != doc.version:
                raise HttpError(409, "version_conflict")
            doc.data = data
            doc.version += 1
            doc.save(update_fields=["data_ct", "version", "updated_at"])
            # 자동 저장이 잦으므로 감사 기록은 사용자·문서당 10분에 한 번만 남긴다(본문은 넣지 않는다).
            if cache.add(f"audit:resume:{user.pk}:{kind}", 1, 600):
                record(
                    "vault.resume.update",
                    actor=user,
                    subject_id=user.pk,
                    target=doc,
                    meta={"kind": kind, "version": doc.version},
                )
    return _document_out(kind, doc)
