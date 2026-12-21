"""에이전트 쓰기 전 백업과 되돌리기."""

from django.http import Http404

from intro.vault.models import BankDocument, ResumeDocument

from .models import AgentBackup

RESUME_PREFIX, BANK_PREFIX = "resume:", "bank:"


def _model_and_kind(doc_type: str):
    prefix, _, kind = doc_type.partition(":")
    if f"{prefix}:" == RESUME_PREFIX and kind in ResumeDocument.Kind.values:
        return ResumeDocument, kind
    if f"{prefix}:" == BANK_PREFIX and kind in BankDocument.Kind.values:
        return BankDocument, kind
    raise Http404


def current(owner, doc_type: str):
    """(문서 행 또는 None, 내용, 버전). 문서가 없으면 (None, None, 0)."""
    model, kind = _model_and_kind(doc_type)
    doc = model.objects.for_owner(owner).filter(kind=kind).first()
    return (doc, doc.data, doc.version) if doc else (None, None, 0)


def save(
    owner, doc_type: str, data, version_before: int, *, token_name: str = "", reason=AgentBackup.Reason.AGENT
):
    """바꾸기 전 내용을 남긴다. 문서가 없었으면(version 0) 남길 것이 없다. 오래된 백업은 지운다."""
    if data is None or version_before == 0:
        return None
    backup = AgentBackup.objects.create(
        owner=owner,
        doc_type=doc_type,
        version_before=version_before,
        reason=reason,
        token_name=token_name,
        data=data,
    )
    stale = (
        AgentBackup.objects.for_owner(owner)
        .order_by("-created_at")
        .values_list("pk", flat=True)[AgentBackup.KEEP :]
    )
    AgentBackup.objects.for_owner(owner).filter(pk__in=list(stale)).delete()
    return backup


def restore(owner, backup: AgentBackup):
    """백업 내용을 현재 문서로 되돌린다(버전은 1 올라간다). 되돌리기 전 내용도 백업해 두 번 되돌릴 수 있다."""
    model, kind = _model_and_kind(backup.doc_type)
    doc = model.objects.for_owner(owner).select_for_update().filter(kind=kind).first()
    if doc is None:
        doc = model(owner=owner, kind=kind, version=1, data=backup.data)
        doc.save()
        return doc
    save(owner, backup.doc_type, doc.data, doc.version, reason=AgentBackup.Reason.RESTORE)
    doc.data = backup.data
    doc.version += 1
    doc.save(update_fields=["data_ct", "version", "updated_at"])
    return doc
