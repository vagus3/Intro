from __future__ import annotations

from typing import Any
from uuid import UUID

from .middleware import current_request_meta
from .models import AuditEvent


def record(
    action: str,
    *,
    actor=None,
    actor_type: str | None = None,
    subject_id: UUID | None = None,
    target: Any = None,
    meta: dict | None = None,
) -> AuditEvent:
    """감사 이벤트 기록. meta에는 개수·종류 같은 메타데이터만 넣고 본문은 넣지 않는다."""
    if actor_type is None:
        if actor is None:
            actor_type = AuditEvent.ActorType.SYSTEM
        elif getattr(actor, "is_staff", False) and getattr(actor, "pk", None) != subject_id:
            actor_type = AuditEvent.ActorType.STAFF
        else:
            actor_type = AuditEvent.ActorType.USER
    request_meta = current_request_meta()
    return AuditEvent.objects.create(
        actor_type=actor_type,
        actor_id=getattr(actor, "pk", None),
        subject_id=subject_id,
        action=action,
        target_type=target._meta.label_lower if target is not None else "",
        target_id=str(target.pk) if target is not None else "",
        ip=request_meta.get("ip"),
        user_agent=request_meta.get("user_agent", ""),
        meta=meta or {},
    )
