"""요청 컨텍스트(IP, User-Agent)를 감사 로그 기록 함수에 전달한다."""

from contextvars import ContextVar

from asgiref.sync import iscoroutinefunction, markcoroutinefunction

_request_meta: ContextVar[dict | None] = ContextVar("intro_request_meta", default=None)


def current_request_meta() -> dict:
    return _request_meta.get() or {}


def _meta_from(request) -> dict:
    # 프록시 뒤에서는 신뢰할 수 있는 프록시가 넣은 헤더만 사용해야 한다(운영 설정에서 조정).
    return {
        "ip": request.META.get("REMOTE_ADDR"),
        "user_agent": (request.META.get("HTTP_USER_AGENT") or "")[:256],
    }


class RequestContextMiddleware:
    sync_capable = True
    async_capable = True

    def __init__(self, get_response):
        self.get_response = get_response
        if iscoroutinefunction(self.get_response):
            markcoroutinefunction(self)

    def __call__(self, request):
        if iscoroutinefunction(self):
            return self.__acall__(request)
        token = _request_meta.set(_meta_from(request))
        try:
            return self.get_response(request)
        finally:
            _request_meta.reset(token)

    async def __acall__(self, request):
        token = _request_meta.set(_meta_from(request))
        try:
            return await self.get_response(request)
        finally:
            _request_meta.reset(token)
