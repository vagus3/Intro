"""API 루트(Django Ninja). 모든 엔드포인트는 세션 인증 + CSRF 검사 + RLS 컨텍스트 설정을 거친다."""

from ninja import NinjaAPI
from ninja.security import SessionAuth

from intro.accounts.api import router as accounts_router
from intro.applications.api import router as applications_router
from intro.notify.api import router as notify_router
from intro.openapi import API_DESCRIPTION, API_TAGS, SHARED_SCHEMAS
from intro.security.rls import set_current_owner
from intro.vault.api import router as vault_router
from intro.vault.bank_api import router as bank_router


class OwnerSessionAuth(SessionAuth):
    """세션 인증(쿠키 + CSRF) 후, 현재 트랜잭션에 RLS 소유자 컨텍스트를 설정한다."""

    def authenticate(self, request, key):
        user = super().authenticate(request, key)
        if user is not None:
            set_current_owner(user.pk)
        return user


class IntroAPI(NinjaAPI):
    """공용 오류 스키마를 components에 더한다(작업별 오류 응답이 $ref로 가리킨다)."""

    def get_openapi_schema(self, **kwargs):
        schema = super().get_openapi_schema(**kwargs)
        schema["components"]["schemas"].update(SHARED_SCHEMAS)
        return schema


api = IntroAPI(
    title="intro API",
    version="0.1.0",
    description=API_DESCRIPTION,
    auth=OwnerSessionAuth(),
    urls_namespace="api",
    openapi_extra={"tags": API_TAGS},
)
api.add_router("/", accounts_router)
api.add_router("/vault", vault_router)
api.add_router("/vault/bank", bank_router)
api.add_router("/", applications_router)
api.add_router("/push", notify_router)
