"""사이트 양식 기준 API(로그인 없이 읽기만).

GET /api/v1/forms/sites            → 모든 채용 사이트의 양식 기준과 항목 이름표
GET /api/v1/forms/sites/{site_id}  → 사이트 하나

내용은 공개 정보와 intro가 정리한 기본값뿐이라 사용자 정보가 없다. 확장 프로그램·웹이 같은 표를 쓴다.
"""

from __future__ import annotations

from ninja import Router
from ninja.errors import HttpError

from intro.openapi import TAG_FORMS, docs

from . import registry
from .schemas import SiteFormOut, SiteFormsOut

router = Router(tags=[TAG_FORMS])


@router.get(
    "/sites",
    auth=None,
    response=SiteFormsOut,
    operation_id="listSiteForms",
    summary="채용 사이트 양식 기준",
    description=(
        "채용 사이트마다 지원 방식, 이름 칸, 지원서 항목, 문항 분량을 세는 기본값과 메모. "
        "값마다 status가 있어요(verified: 공식 문서로 확인, assumed: 확인 전 기본값). "
        "화면·공고·문항에 적힌 기준이 있으면 그쪽이 우선이에요. 로그인 없이 볼 수 있어요."
    ),
)
def list_site_forms(request):
    data = registry.load()
    return {
        "version": data["version"],
        "updated": data["updated"],
        "fields": data["fields"],
        "sites": data["sites"],
    }


@router.get(
    "/sites/{site_id}",
    auth=None,
    response=SiteFormOut,
    operation_id="getSiteForm",
    summary="채용 사이트 양식 기준 하나",
    description="사이트 id(wanted·saramin·greenhouse 등) 하나의 양식 기준. 로그인 없이 볼 수 있어요.",
    openapi_extra=docs((404, "그런 사이트가 없음.")),
)
def get_site_form(request, site_id: str):
    entry = registry.site(site_id)
    if entry is None:
        raise HttpError(404, "그런 채용 사이트가 없어요.")
    return entry
