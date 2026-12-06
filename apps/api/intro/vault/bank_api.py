"""경험 보관함 API: 직접 추가한 항목과 공고별 이력서. 이력서 문서 API(api.py)와 같은 규칙을 따른다.

GET  /api/v1/vault/bank/items      → {"kind", "version", "data": {"items": [...]} | null, "updated_at"}
PUT  /api/v1/vault/bank/items      body {"version": n, "data": {"items": [...]}}
GET/PUT /api/v1/vault/bank/variants 도 같고 data는 {"variants": [...]}이다.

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

from .api import _check_owner
from .bank_schemas import BankDocOut, ItemsPut, VariantsPut
from .models import BankDocument

router = Router(tags=["경험 보관함"])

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


@router.get("/items", response=BankDocOut)
def get_items(request):
    _check_owner(request)
    return _envelope(request.user, BankDocument.Kind.ITEMS)


@router.put("/items", response=BankDocOut)
def put_items(request, payload: ItemsPut):
    _check_owner(request)
    items = payload.data.items
    ids = [item.id for item in items]
    if len(set(ids)) != len(ids):
        raise HttpError(422, "같은 id의 항목이 두 번 들어 있어요.")
    data = {"items": [item.model_dump() for item in items]}
    meta = {"count": len(items), "kinds": sorted({item.kind for item in items})}
    return _store(request, BankDocument.Kind.ITEMS, data, payload.version, meta)


@router.get("/variants", response=BankDocOut)
def get_variants(request):
    _check_owner(request)
    return _envelope(request.user, BankDocument.Kind.VARIANTS)


@router.put("/variants", response=BankDocOut)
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
