"""에이전트 토큰 관리(사용자 화면용, 세션 + CSRF): 목록, 발급, 폐기."""

from uuid import UUID

from django.db import transaction
from django.utils import timezone
from ninja import Router, Status
from ninja.errors import HttpError

from intro.accounts import api as accounts_api
from intro.audit.service import record
from intro.openapi import CSRF_FAILED, INVALID_ID, REAUTH, TAG_AGENT, UNAUTHORIZED, docs

from . import backups, tokens
from .models import AgentBackup, AgentToken
from .schemas import BackupOut, TokenCreatedOut, TokenCreateIn, TokenOut

router = Router()


@router.get(
    "/agent-tokens",
    response=list[TokenOut],
    operation_id="listAgentTokens",
    summary="에이전트 토큰 목록",
    description=(
        "내가 발급한 토큰을 최근 순으로 돌려줍니다. 폐기·만료된 토큰도 포함합니다. 토큰 원문은 없습니다."
    ),
    tags=[TAG_AGENT],
    openapi_extra=docs(UNAUTHORIZED),
)
def list_tokens(request):
    return list(AgentToken.objects.for_owner(request.user))


@router.post(
    "/agent-tokens",
    response={201: TokenCreatedOut},
    operation_id="createAgentToken",
    summary="에이전트 토큰 발급",
    description=(
        "이름·범위·유효 기간을 정해 토큰을 발급합니다. 원문은 이 응답에서 한 번만 보입니다. "
        "최근 5분 안에 재인증해야 하고, 유효한 토큰은 계정당 10개까지입니다."
    ),
    tags=[TAG_AGENT],
    openapi_extra=docs(
        REAUTH,
        CSRF_FAILED,
        (409, '유효한 토큰이 이미 10개. 본문 `{"detail": "too_many_tokens"}`.'),
        (422, "범위가 읽기 범위가 아니거나 이름·기간이 규칙에 맞지 않음."),
    ),
)
def create_token(request, payload: TokenCreateIn):
    accounts_api.require_recent_auth(request)
    user = request.user
    if tokens.active_tokens(user).count() >= tokens.MAX_ACTIVE_TOKENS:
        raise HttpError(409, "too_many_tokens")
    row, raw = tokens.issue(user, name=payload.name.strip(), scopes=list(payload.scopes), days=payload.days)
    record(
        "agent.token.create",
        actor=user,
        subject_id=user.pk,
        target=row,
        meta={"scopes": row.scopes, "days": payload.days},
    )
    return Status(201, {**TokenOut.from_orm(row).dict(), "token": raw})


@router.delete(
    "/agent-tokens/{token_id}",
    response={204: None},
    operation_id="revokeAgentToken",
    summary="에이전트 토큰 폐기",
    description="토큰을 바로 못 쓰게 합니다. 이미 폐기됐어도 204입니다. 재인증은 필요 없습니다.",
    tags=[TAG_AGENT],
    openapi_extra=docs(UNAUTHORIZED, CSRF_FAILED, INVALID_ID, (404, "내 토큰이 아니거나 없음.")),
)
def revoke_token(request, token_id: UUID):
    row = AgentToken.objects.for_owner(request.user).filter(pk=token_id).first()
    if row is None:
        raise HttpError(404, "not_found")
    if row.revoked_at is None:
        row.revoked_at = timezone.now()
        row.save(update_fields=["revoked_at", "updated_at"])
        record("agent.token.revoke", actor=request.user, subject_id=request.user.pk, target=row)
    return Status(204, None)


@router.get(
    "/agent-backups",
    response=list[BackupOut],
    operation_id="listAgentBackups",
    summary="에이전트 변경 전 백업 목록",
    description=(
        "에이전트가 문서를 바꾸기 직전(또는 되돌리기 직전)의 내용을 최근 순으로 20개까지 돌려줍니다. "
        "목록에는 내용이 없고, 되돌리기로만 복원합니다."
    ),
    tags=[TAG_AGENT],
    openapi_extra=docs(UNAUTHORIZED),
)
def list_backups(request):
    return list(AgentBackup.objects.for_owner(request.user)[: AgentBackup.KEEP])


@router.post(
    "/agent-backups/{backup_id}/restore",
    response=BackupOut,
    operation_id="restoreAgentBackup",
    summary="에이전트 변경 되돌리기",
    description=(
        "백업 내용을 현재 문서로 되돌립니다(문서 version은 1 올라갑니다). 되돌리기 전 내용도 백업되므로 "
        "다시 되돌릴 수 있습니다. 최근 5분 안에 재인증해야 합니다."
    ),
    tags=[TAG_AGENT],
    openapi_extra=docs(REAUTH, CSRF_FAILED, INVALID_ID, (404, "내 백업이 아니거나 없음.")),
)
def restore_backup(request, backup_id: UUID):
    accounts_api.require_recent_auth(request)
    user = request.user
    with transaction.atomic():
        backup = AgentBackup.objects.for_owner(user).filter(pk=backup_id).first()
        if backup is None:
            raise HttpError(404, "not_found")
        backups.restore(user, backup)
        record(
            "agent.restore",
            actor=user,
            subject_id=user.pk,
            target=backup,
            meta={"doc": backup.doc_type, "version_before": backup.version_before},
        )
    return backup
