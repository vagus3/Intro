from uuid import UUID

from django.shortcuts import get_object_or_404
from ninja import Router, Status
from ninja.errors import HttpError

from intro.audit.service import record

from .models import Experience
from .schemas import ExperienceIn, ExperienceOut, ExperiencePatch

router = Router(tags=["경험 보관함"])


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
