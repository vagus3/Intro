"""경험 보관함 API: 직접 추가한 항목과 공고별 이력서. 이력서 문서 API(api.py)와 같은 규칙을 따른다.

GET  /api/v1/vault/bank/items      → {"kind", "version", "data": {"items": [...]} | null, "updated_at"}
PUT  /api/v1/vault/bank/items      body {"version": n, "data": {"items": [...]}}
GET/PUT /api/v1/vault/bank/variants 도 같고 data는 {"variants": [...]}이다.
GET/PUT /api/v1/vault/bank/accounts 도 같고 data는 {"accounts": [...]}이다(채용 사이트 가입·로그인 표시).

- 행이 없으면 version 0, data null. version 0으로 처음 쓰면 행을 만들고 version 1이 된다.
- 버전이 다르면 409 version_conflict. 다른 계정의 X-Intro-Owner면 401 owner_mismatch.
- 감사 기록은 사용자·종류당 10분에 한 번만 남기고, 개수와 종류만 담는다. 제목·회사명·본문은 넣지 않는다.
"""

import json

from django.core.cache import cache
from django.db import IntegrityError, transaction
from ninja import Router
from ninja.errors import HttpError

from intro.audit.service import record
from intro.common import ratelimit
from intro.openapi import (
    CSRF_FAILED,
    OWNER_HEADER,
    OWNER_MISMATCH,
    RATE_LIMITED,
    TAG_BANK,
    UNAUTHORIZED,
    VERSION_CONFLICT,
    docs,
)

from .api import _check_owner
from .bank_schemas import AccountsPut, BankDocOut, ItemsPut, VariantsPut
from .models import BankDocument

router = Router()

MAX_DOCUMENT_BYTES = 262144
SAVE_LIMIT_PER_MINUTE = 120


def _envelope(user, kind: str) -> dict:
    doc = BankDocument.objects.for_owner(user).filter(kind=kind).first()
    if doc is None:
        return {"kind": kind, "version": 0, "data": None, "updated_at": None}
    return {"kind": kind, "version": doc.version, "data": doc.data, "updated_at": doc.updated_at}


def _store(request, kind: str, data: dict, version: int, meta: dict) -> dict:
    user = request.user
    if not ratelimit.hit(f"bank:{user.pk}", limit=SAVE_LIMIT_PER_MINUTE, window_seconds=60):
        raise HttpError(429, "저장 요청이 너무 많아요. 잠시 후 다시 시도하세요.")
    if len(json.dumps(data, ensure_ascii=False).encode()) > MAX_DOCUMENT_BYTES:
        raise HttpError(413, "보관함 문서가 너무 커요.")

    with transaction.atomic():
        # 같은 문서에 대한 동시 저장은 한 번에 하나만 통과한다.
        doc = BankDocument.objects.for_owner(user).select_for_update().filter(kind=kind).first()
        if doc is None:
            if version != 0:
                raise HttpError(409, "version_conflict")
            try:
                with transaction.atomic():
                    doc = BankDocument(owner=user, kind=kind, version=1, data=data)
                    doc.save()
            except IntegrityError as exc:
                raise HttpError(409, "version_conflict") from exc
        else:
            if version != doc.version:
                raise HttpError(409, "version_conflict")
            doc.data = data
            doc.version += 1
            doc.save(update_fields=["data_ct", "version", "updated_at"])
    # 자동 저장이 잦으므로 감사 기록은 사용자·종류당 10분에 한 번만 남긴다(개수·종류만, 제목은 넣지 않는다).
    if cache.add(f"audit:bank:{user.pk}:{kind}", 1, 600):
        record(f"vault.bank.{kind}.save", actor=user, subject_id=user.pk, target=doc, meta=meta)
    return {"kind": kind, "version": doc.version, "data": data, "updated_at": doc.updated_at}


BANK_TOO_LARGE = (413, "문서 JSON이 256KB(262144바이트)를 넘음. 본문 `보관함 문서가 너무 커요.`")


@router.get(
    "/items",
    response=BankDocOut,
    operation_id="getBankItems",
    summary="보관함 항목 불러오기",
    description=(
        "직접 추가한 보관함 항목 문서를 돌려줍니다. 문서가 없으면 version 0과 data null입니다. "
        "헤더 `X-Intro-Owner`를 보내면 현재 로그인 계정과 같은지 확인합니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(UNAUTHORIZED, OWNER_MISMATCH, parameters=[OWNER_HEADER]),
)
def get_items(request):
    _check_owner(request)
    return _envelope(request.user, BankDocument.Kind.ITEMS)


@router.put(
    "/items",
    response=BankDocOut,
    operation_id="saveBankItems",
    summary="보관함 항목 저장",
    description=(
        "data.items를 문서 전체로 저장합니다(최대 200개). 같은 id가 두 번 들어 있으면 422입니다. "
        "항목 kind는 skill, trait, activity 중 하나입니다. 저장 규칙(version, 계정마다 분당 120회)은 "
        "이력서와 같습니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        OWNER_MISMATCH,
        VERSION_CONFLICT,
        BANK_TOO_LARGE,
        RATE_LIMITED,
        (422, "항목 규칙 위반(id 중복, 허용되지 않은 필드·kind, 길이 초과 등)."),
        parameters=[OWNER_HEADER],
    ),
)
def put_items(request, payload: ItemsPut):
    _check_owner(request)
    items = payload.data.items
    ids = [item.id for item in items]
    if len(set(ids)) != len(ids):
        raise HttpError(422, "같은 id의 항목이 두 번 들어 있어요.")
    data = {"items": [item.model_dump() for item in items]}
    meta = {"count": len(items), "kinds": sorted({item.kind for item in items})}
    return _store(request, BankDocument.Kind.ITEMS, data, payload.version, meta)


@router.get(
    "/variants",
    response=BankDocOut,
    operation_id="getBankVariants",
    summary="공고별 이력서 불러오기",
    description=(
        "공고별 이력서 문서를 돌려줍니다. 문서가 없으면 version 0과 data null입니다. "
        "헤더 `X-Intro-Owner`를 보내면 현재 로그인 계정과 같은지 확인합니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(UNAUTHORIZED, OWNER_MISMATCH, parameters=[OWNER_HEADER]),
)
def get_variants(request):
    _check_owner(request)
    return _envelope(request.user, BankDocument.Kind.VARIANTS)


@router.put(
    "/variants",
    response=BankDocOut,
    operation_id="saveBankVariants",
    summary="공고별 이력서 저장",
    description=(
        "공고별 이력서 문서를 문서 전체로 저장합니다(최대 30개). 같은 공고(posting)에는 이력서를 하나만 둘 "
        "수 있고, "
        "order에는 `entry:` 또는 `item:`으로 시작하는 참조만 넣을 수 있습니다. 저장 규칙은 보관함 항목과 "
        "같습니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        OWNER_MISMATCH,
        VERSION_CONFLICT,
        BANK_TOO_LARGE,
        RATE_LIMITED,
        (422, "규칙 위반(id 또는 공고 중복, order 중복·형식 오류, 허용되지 않은 필드, 길이 초과 등)."),
        parameters=[OWNER_HEADER],
    ),
)
def put_variants(request, payload: VariantsPut):
    _check_owner(request)
    variants = payload.data.variants
    if len({v.id for v in variants}) != len(variants):
        raise HttpError(422, "같은 id의 공고별 이력서가 두 번 들어 있어요.")
    if len({v.posting for v in variants}) != len(variants):
        raise HttpError(422, "한 공고에는 이력서를 하나만 만들 수 있어요.")
    for variant in variants:
        if len(set(variant.order)) != len(variant.order):
            raise HttpError(422, "넣을 항목 순서에 같은 항목이 두 번 있어요.")
    data = {"variants": [variant.model_dump() for variant in variants]}
    return _store(request, BankDocument.Kind.VARIANTS, data, payload.version, {"count": len(variants)})


@router.get(
    "/accounts",
    response=BankDocOut,
    operation_id="getBankAccounts",
    summary="채용 사이트 계정 표시 불러오기",
    description=(
        "채용 사이트마다 가입 페이지를 열어 봤는지, 가입했는지, 연결 확장이 마지막으로 본 로그인 상태를 "
        "돌려줍니다. 다른 사이트의 아이디·비밀번호·쿠키는 저장하지 않습니다. 문서가 없으면 version 0과 "
        "data null입니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(UNAUTHORIZED, OWNER_MISMATCH, parameters=[OWNER_HEADER]),
)
def get_accounts(request):
    _check_owner(request)
    return _envelope(request.user, BankDocument.Kind.ACCOUNTS)


@router.put(
    "/accounts",
    response=BankDocOut,
    operation_id="saveBankAccounts",
    summary="채용 사이트 계정 표시 저장",
    description=(
        "채용 사이트 계정 표시 문서를 문서 전체로 저장합니다(최대 50개, 사이트마다 하나). "
        "state는 opened(가입 페이지를 열어 봄)·joined(가입함), "
        "session은 확장이 본 로그인 상태(in·out)입니다. 저장 규칙은 보관함 항목과 같습니다. "
        "감사 기록에는 개수와 상태별 수만 남기고 사이트 이름은 남기지 않습니다."
    ),
    tags=[TAG_BANK],
    openapi_extra=docs(
        UNAUTHORIZED,
        CSRF_FAILED,
        OWNER_MISMATCH,
        VERSION_CONFLICT,
        BANK_TOO_LARGE,
        RATE_LIMITED,
        (422, "규칙 위반(같은 사이트 두 번, 알 수 없는 상태, 허용되지 않은 필드, 시각 형식 등)."),
        parameters=[OWNER_HEADER],
    ),
)
def put_accounts(request, payload: AccountsPut):
    _check_owner(request)
    accounts = payload.data.accounts
    if len({account.site for account in accounts}) != len(accounts):
        raise HttpError(422, "같은 사이트가 두 번 들어 있어요.")
    data = {"accounts": [account.model_dump() for account in accounts]}
    meta = {
        "count": len(accounts),
        "joined": sum(account.state == "joined" for account in accounts),
        "signed_in": sum(account.session == "in" for account in accounts),
    }
    return _store(request, BankDocument.Kind.ACCOUNTS, data, payload.version, meta)
