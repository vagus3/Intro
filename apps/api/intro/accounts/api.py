"""내 계정: 정보 조회, 동의 관리, 내 데이터 내보내기(열람·전송), 탈퇴(파기)."""

from allauth.account.decorators import reauthentication_required
from allauth.core.exceptions import ReauthenticationRequired
from allauth.mfa.models import Authenticator
from django.contrib.auth import logout
from ninja import Router, Schema, Status
from ninja.errors import HttpError

from intro import textrules
from intro.applications.models import JobPosting
from intro.audit.service import record
from intro.security.crypto import vault
from intro.support.models import Inquiry
from intro.vault.models import BankDocument, Experience, Profile, ResumeDocument

router = Router(tags=["내 계정"])


class SecurityStatus(Schema):
    passkeys: int
    totp: bool


class MeOut(Schema):
    id: str
    email: str
    ai_training_opt_in: bool
    textrules_implementation: str
    security: SecurityStatus


class ConsentIn(Schema):
    ai_training_opt_in: bool


@reauthentication_required
def _ensure_recent_auth(request):
    return None


def require_recent_auth(request) -> None:
    """민감 작업 전 재인증(5분 이내) 확인. 실패 시 프런트가 allauth 재인증 흐름을 띄운다."""
    try:
        _ensure_recent_auth(request)
    except ReauthenticationRequired as exc:
        raise HttpError(401, "reauthentication_required") from exc


@router.get("/me", response=MeOut)
def me(request):
    user = request.user
    authenticators = Authenticator.objects.filter(user=user)
    return {
        "id": str(user.pk),
        "email": user.email,
        "ai_training_opt_in": user.ai_training_opt_in,
        "textrules_implementation": textrules.IMPLEMENTATION,
        "security": {
            "passkeys": authenticators.filter(type=Authenticator.Type.WEBAUTHN).count(),
            "totp": authenticators.filter(type=Authenticator.Type.TOTP).exists(),
        },
    }


@router.patch("/me/consents", response=MeOut)
def update_consents(request, payload: ConsentIn):
    user = request.user
    user.ai_training_opt_in = payload.ai_training_opt_in
    user.save(update_fields=["ai_training_opt_in"])
    record(
        "account.consent.update",
        actor=user,
        subject_id=user.pk,
        meta={"ai_training_opt_in": payload.ai_training_opt_in},
    )
    return me(request)


def _bank_data(user, kind: str):
    doc = BankDocument.objects.for_owner(user).filter(kind=kind).first()
    return doc.data if doc else None


@router.post("/me/export")
def export_my_data(request):
    """내 데이터 전체를 복호화해 JSON으로 내려준다(열람·전송 요구 대응)."""
    require_recent_auth(request)
    user = request.user
    profile = Profile.objects.for_owner(user).first()
    postings = JobPosting.objects.for_owner(user).prefetch_related("questions__answer")
    resume = ResumeDocument.objects.for_owner(user).filter(kind=ResumeDocument.Kind.SOURCE).first()
    resume_ja = ResumeDocument.objects.for_owner(user).filter(kind=ResumeDocument.Kind.JA).first()
    data = {
        "account": {"email": user.email, "joined": user.date_joined.isoformat()},
        "profile": profile.data if profile else None,
        "resume": resume.data if resume else None,
        "resume_ja": resume_ja.data if resume_ja else None,
        "bank_items": _bank_data(user, BankDocument.Kind.ITEMS),
        "resume_variants": _bank_data(user, BankDocument.Kind.VARIANTS),
        "experiences": [
            {"kind": e.kind, "title": e.title, "star": e.star, "tags": e.tags}
            for e in Experience.objects.for_owner(user)
        ],
        "inquiries": [
            {
                "category": i.category,
                "subject": i.subject,
                "body": i.body,
                "lang": i.lang,
                "status": i.status,
                "answer": i.answer if i.status == Inquiry.Status.ANSWERED else "",
                "created_at": i.created_at.isoformat(),
                "answered_at": i.answered_at.isoformat() if i.answered_at else None,
            }
            for i in Inquiry.objects.for_owner(user)
        ],
        "postings": [
            {
                "company": p.company,
                "role": p.role,
                "status": p.status,
                "questions": [
                    {"prompt": q.prompt, "answer": q.answer.body if hasattr(q, "answer") else None}
                    for q in p.questions.all()
                ],
            }
            for p in postings
        ],
    }
    record("account.export", actor=user, subject_id=user.pk)
    return data


@router.delete("/me", response={204: None})
def delete_account(request):
    """탈퇴: 사용자 키를 먼저 파기(crypto-shredding)한 뒤 계정과 데이터를 삭제한다."""
    require_recent_auth(request)
    user = request.user
    user_id = user.pk
    record("account.delete", actor=user, subject_id=user_id)
    vault.shred(user_id)
    user.delete()
    logout(request)
    return Status(204, None)
