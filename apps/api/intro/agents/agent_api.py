"""에이전트용 API(`/api/agent/v1`): Bearer 토큰으로만 쓴다. 읽기 범위만 있다.

사용자 화면용 API(`/api/v1`)와 인증이 달라 명세도 따로 둔다. 1단계에는 토큰 확인용 `/me`만 있고,
읽기 엔드포인트는 다음 단계에서 이 API에 더한다.
"""

from django.conf import settings
from ninja import NinjaAPI

from .auth import AgentTokenAuth
from .schemas import AgentMeOut

agent_api = NinjaAPI(
    title="intro 에이전트 API",
    version="0.1.0",
    description=(
        "사용자가 설정 화면에서 발급한 토큰으로 AI 에이전트가 쓰는 API입니다. "
        "`Authorization: Bearer <토큰>` 헤더로 인증하며, 토큰의 범위 안에서 읽기만 할 수 있습니다. "
        "약관 동의, 결제, 계정 삭제, 지원서 제출은 이 API로 할 수 없습니다."
    ),
    auth=AgentTokenAuth(),
    urls_namespace="agent_api",
    docs_url="/docs" if settings.INTRO_API_DOCS != "off" else None,
    openapi_url="/openapi.json" if settings.INTRO_API_DOCS != "off" else None,
)


@agent_api.get(
    "/me",
    response=AgentMeOut,
    operation_id="getAgentMe",
    summary="내 토큰 정보",
    description=(
        "현재 토큰의 이름, 허용된 범위, 만료 시각을 돌려줍니다. 토큰이 맞게 동작하는지 확인할 때 씁니다."
    ),
)
def agent_me(request):
    token = request.agent_token
    return {"token_name": token.name, "scopes": token.scopes, "expires_at": token.expires_at}
