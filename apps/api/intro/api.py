"""API 루트(Django Ninja). 모든 엔드포인트는 세션 인증 + CSRF 검사 + RLS 컨텍스트 설정을 거친다."""

from django.conf import settings
from django.contrib.admin.views.decorators import staff_member_required
from django.core.exceptions import ImproperlyConfigured
from ninja import NinjaAPI
from ninja.security import SessionAuth

from intro.accounts.api import router as accounts_router
from intro.applications.api import router as applications_router
from intro.billing.api import router as billing_router
from intro.billing.service import BillingError
from intro.formspec.api import router as formspec_router
from intro.notify.api import router as notify_router
from intro.openapi import API_DESCRIPTION, API_TAGS, SHARED_SCHEMAS, extra_paths
from intro.security.rls import set_current_owner
from intro.support.api import router as support_router
from intro.vault.api import router as vault_router
from intro.vault.bank_api import router as bank_router


class OwnerSessionAuth(SessionAuth):
    """세션 인증(쿠키 + CSRF) 후, 현재 트랜잭션에 RLS 소유자 컨텍스트를 설정한다."""

    def authenticate(self, request, key):
        user = super().authenticate(request, key)
        if user is not None:
            set_current_owner(user.pk)
        return user


DOCS_MODES = ("public", "staff", "off")


def docs_options(mode: str) -> dict:
    """INTRO_API_DOCS 값을 NinjaAPI 문서 옵션으로 바꾼다. public은 공개, staff는 관리자만, off는 끈다."""
    if mode == "public":
        return {"docs_url": "/docs", "openapi_url": "/openapi.json"}
    if mode == "staff":
        return {
            "docs_url": "/docs",
            "openapi_url": "/openapi.json",
            "docs_decorator": staff_member_required,
        }
    if mode == "off":
        return {"docs_url": None, "openapi_url": None}
    raise ImproperlyConfigured(f"INTRO_API_DOCS는 {', '.join(DOCS_MODES)} 중 하나여야 합니다.")


class IntroAPI(NinjaAPI):
    """명세에 공용 오류 스키마와 Ninja 밖의 AI 엔드포인트를 더한다(뷰 동작은 그대로)."""

    def get_openapi_schema(self, **kwargs):
        schema = super().get_openapi_schema(**kwargs)
        paths, schemas = extra_paths()
        components = schema["components"]["schemas"]
        components.update(SHARED_SCHEMAS)
        for name, value in schemas.items():
            components.setdefault(name, value)
        schema["paths"].update(paths)
        return schema


api = IntroAPI(
    title="intro API",
    version="0.1.0",
    description=API_DESCRIPTION,
    auth=OwnerSessionAuth(),
    urls_namespace="api",
    openapi_extra={"tags": API_TAGS},
    **docs_options(settings.INTRO_API_DOCS),
)
api.add_router("/", accounts_router)
api.add_router("/vault", vault_router)
api.add_router("/vault/bank", bank_router)
api.add_router("/", applications_router)
api.add_router("/push", notify_router)
api.add_router("/support", support_router)
api.add_router("/billing", billing_router)
api.add_router("/forms", formspec_router)


@api.exception_handler(BillingError)
def billing_error(request, exc: BillingError):
    """결제 오류는 화면이 다음 행동(본인확인, 요금제 안내 등)을 고를 수 있게 code를 함께 보낸다."""
    return api.create_response(request, {"detail": exc.message, "code": exc.code}, status=exc.status)
