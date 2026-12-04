# ADR-0002. Django + Django Ninja 모듈형 모놀리스

- 상태: 채택 (2026-11-29)

## 맥락
핵심 난이도는 인증(소셜·패스키·재인증), 권한, 암호화, 감사 같은 보안 기본기다. AI 생성은 SSE 스트리밍이 필요하다.

## 결정
Django 6.1 + Django Ninja로 하나의 백엔드를 만들고, 앱(accounts, security, audit, vault, applications, ai) 단위로 경계를 나눈다. AI 스트림은 ASGI 비동기 뷰(Granian)로 처리한다.

## 결과
- 좋은 점: allauth·관리자·ORM·마이그레이션·CSRF·CSP를 기본으로, Ninja로 타입 스키마와 OpenAPI 문서
- 감수할 점: ORM 비동기가 부분적이라 비동기 뷰에서 `sync_to_async` 필요, `ATOMIC_REQUESTS`가 비동기 뷰에 적용되지 않음(직접 `owner_scope`)

## 검토한 대안
- FastAPI: 비동기는 자연스럽지만 인증·관리자·마이그레이션을 직접 조립해야 함. AI 서비스 분리 시 재검토
