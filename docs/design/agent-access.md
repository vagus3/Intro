# 에이전트 직접 연결 (토큰 · API · MCP)

AI 에이전트가 화면 없이 내 이력서·보관함·공고를 읽도록, 사용자가 발급하는 범위 제한 토큰을 둔다.

## 원칙
- ADR-0005 유지: 서버는 채용 사이트에 로그인·제출하지 않는다. 약관 동의, 결제, 계정 삭제·내보내기, 지원서 제출은 토큰으로 할 수 없다.
- 1차는 읽기 전용(`resume:read`, `bank:read`, `postings:read`). 쓰기·초안 생성 범위는 뒤 단계에서 따로 연다.
- 개인정보가 외부 에이전트로 나가므로 사용자가 직접 발급하고, 언제든 폐기할 수 있다.

## 1단계(이 문서가 설명하는 구현)
- 모델 `agents.AgentToken`: 이름, 범위, 만료(기본 30일, 최대 90일), 폐기 시각, 마지막 사용. 원문은 발급 응답에서 한 번만 보이고 SHA-256 해시만 저장한다.
- RLS를 걸지 않는다: 인증 시점에는 소유자를 모르고 해시로 먼저 찾아야 하기 때문이다. 이름·범위·해시뿐이고, 목록·폐기는 항상 `for_owner`로 한다. 인증에 성공하면 그 소유자로 `set_current_owner`를 걸어 다른 테이블은 평소처럼 RLS가 막는다.
- 사용자 화면용 API(세션 + CSRF, `/api/v1`): `GET/POST /agent-tokens`, `DELETE /agent-tokens/{id}`. 발급은 최근 5분 안 재인증 필요, 유효 토큰은 계정당 10개까지, 발급·폐기는 감사 기록.
- 에이전트용 API(Bearer, `/api/agent/v1`, 명세 `/api/agent/v1/openapi.json`): 지금은 토큰 확인용 `GET /me`뿐. 사용자 화면용 API는 토큰을 받지 않고, 에이전트용 API는 세션 쿠키를 받지 않는다. 토큰별 분당 120회 제한.

## 2단계: 설정 화면
`/settings/agent`: 발급(이름·범위·기간·전달 동의), 원문 한 번 표시, 목록, 폐기. 웹의 `/api/agent/*`는 Django로 프록시한다.

## 3단계: 읽기 엔드포인트
- `GET /api/agent/v1/resume/{kind}`(`resume:read`), `/bank/items`·`/bank/variants`(`bank:read`), `/postings`·`/postings/{id}`(`postings:read`).
- 화면용 API의 같은 함수를 불러 쓴다(응답 모양과 소유자 필터가 한 곳에만 있게). 다른 점은 Bearer 인증, 범위 검사, 감사 기록(`agent.read`, 토큰·범위당 10분에 한 번, 본문 없음)뿐이다.
- 쓰기 메서드는 없다. 에이전트 명세(`/api/agent/v1/docs`, `openapi.json`)는 개인정보가 없어서 `INTRO_API_DOCS`와 상관없이 공개하고, 사본은 `docs/api/agent-openapi.json`이다.
- `llms.txt`에 토큰 안내와 에이전트 API 주소를 넣었다.

## 4단계: 원격 MCP 서버
- `POST /api/agent/mcp`(Streamable HTTP, 상태 없음): `initialize`, `ping`, `tools/list`, `tools/call`을 JSON으로 처리한다. GET은 405(서버가 먼저 보내는 스트림 없음), 알림은 202.
- 같은 Bearer 토큰·범위·레이트리밋·감사 기록. 도구는 에이전트용 REST 함수를 그대로 부르고, 토큰 범위에 없는 도구는 목록에 나오지 않는다. 읽기 도구만 있다(`readOnlyHint`).
- 도구: `get_token_info`, `get_resume`, `get_bank_items`, `get_bank_variants`, `list_postings`, `get_posting`.
- 설정 화면과 `llms.txt`에 MCP 주소를 안내한다. OAuth 위임이 생기면 같은 서버 앞에 인가 서버를 붙인다.

## 5단계: 쓰기 범위(문서 단위, 되돌릴 수 있게)
- 웹 화면이 서버에 동기화하는 것은 이력서(원본·일본어판·영문판)와 보관함(항목·공고별 이력서)뿐이다. 지원 공고·답변은 아직 브라우저에서만 쓰이므로(서버 `/postings`는 화면이 채우지 않는다) 쓰기 범위는 이 두 문서에 둔다.
- `resume:write`, `bank:write`: `PUT /api/agent/v1/resume/{kind}`, `/bank/items`, `/bank/variants`와 MCP `update_*` 도구. 화면과 같은 검증·`version` 충돌 검사를 쓰고, 문서를 통째로 바꾼다. 먼저 읽어 `version`을 받아야 한다.
- 바꾸기 전 내용은 `AgentBackup`(봉인, RLS, 계정당 최근 20개)에 남긴다. 저장에 성공했을 때만 남기고, 되돌리기도 그 전 내용을 남겨 다시 되돌릴 수 있다. 사용자는 `GET /api/v1/agent-backups`, `POST /api/v1/agent-backups/{id}/restore`(최근 재인증 필요)로 되돌린다.
- 쓰기는 토큰당 분당 30회, 모든 쓰기를 `agent.write`로 감사 기록(문서 종류·버전만). 되돌리기는 `agent.restore`.
- 답변 초안 생성(`drafts:generate`)은 열지 않는다: 에이전트가 직접 쓸 수 있고, 열면 사용자의 AI 한도·결제 한도를 에이전트가 쓰게 된다. 지원 공고·답변 쓰기도 화면이 서버 데이터를 쓰지 않아 보류한다.
- 웹 화면의 쓰기 범위 선택과 "되돌리기" 목록은 다음 PR.

## 6단계: OAuth 위임 (설계, 구현 전)
목표: 사용자가 토큰을 복사해 붙여 넣지 않고, Claude 같은 MCP 클라이언트에서 "연결"을 누르면 우리 로그인·동의 화면을 거쳐 연결된다. 직접 발급 토큰은 그대로 둔다.

### 표준
MCP 인가 규격(OAuth 2.1)을 따른다: 인가 코드 + PKCE(S256만), 클라이언트 동적 등록(RFC 7591), 인가 서버 메타데이터(RFC 8414), 보호 자원 메타데이터(RFC 9728), 자원 지정(RFC 8707). 암묵 승인(implicit)·비밀번호 승인은 지원하지 않는다.

### 엔드포인트 (Django, 에이전트용 API와 같은 도메인)
- `GET /.well-known/oauth-protected-resource`: 자원은 `/api/agent/mcp`와 `/api/agent/v1`, 인가 서버는 같은 출처.
- `GET /.well-known/oauth-authorization-server`: 아래 엔드포인트, `code_challenge_methods_supported=["S256"]`, `grant_types_supported=["authorization_code","refresh_token"]`.
- `POST /api/agent/oauth/register`: 공개 클라이언트(비밀 없음)만. 이름·리다이렉트 URI를 받는다. 리다이렉트는 `https://` 또는 루프백(`http://127.0.0.1`, `localhost`)만, 정확히 일치로만 허용. 등록은 IP별 분당 제한.
- `GET /oauth/authorize`(웹 화면): 로그인한 사용자에게 클라이언트 이름·요청 범위·리다이렉트 도메인을 보여 주는 동의 화면. 읽기 범위는 기본 선택, 쓰기 범위는 따로 체크하고 5단계와 같은 경고를 보인다. 승인하면 1회용 인가 코드(60초, PKCE 바인딩)로 리다이렉트. 최근 본인 확인이 없으면 재인증 먼저.
- `POST /api/agent/oauth/token`: 코드 교환과 갱신. 교환 시 PKCE 검증, `redirect_uri`·`resource` 일치 확인.
- `POST /api/agent/oauth/revoke`(RFC 7009): 클라이언트가 스스로 폐기.
- MCP·REST의 401에는 `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`를 붙여 클라이언트가 인가 흐름을 찾게 한다.

### 토큰과 데이터
- 발급 결과는 기존 `AgentToken`을 재사용한다(`intro_at_` 접두사, 해시 저장, 범위·만료·폐기·감사·레이트리밋·RLS 흐름 그대로). 접근 토큰은 1시간, 갱신 토큰은 30일(사용할 때마다 회전, 이전 것은 즉시 무효, 재사용이 감지되면 그 연결 전체를 폐기).
- 새 모델: `OAuthClient`(이름, 리다이렉트 목록, 생성 시각), `OAuthGrant`(사용자·클라이언트·범위·폐기 시각, 갱신 토큰 해시). 인가 코드는 짧은 수명이라 캐시 대신 해시만 저장하는 테이블에 둔다.
- 설정 화면의 "내 토큰" 목록에 연결된 앱(클라이언트 이름, 범위, 마지막 사용)을 함께 보이고, 폐기하면 그 연결의 접근·갱신 토큰이 모두 무효가 된다.
- 범위는 지금과 같은 5개를 쓰고 더 늘리지 않는다. 사용자가 동의 화면에서 줄일 수 있다.

### 위험과 대응
- 피싱형 클라이언트 등록: 동의 화면에 등록한 이름과 리다이렉트 도메인을 그대로 보이고, 이름은 검증된 것이 아님을 표시. 새로 등록된 클라이언트는 쓰기 범위를 처음엔 허용하되 항상 별도 체크로만 준다.
- 코드·토큰 탈취: PKCE 필수, 코드 1회용·60초, 정확 일치 리다이렉트, 갱신 토큰 회전·재사용 탐지.
- 동의 우회: ADR-0005 그대로, OAuth로도 제출·결제·약관·계정 삭제 범위는 만들지 않는다.

### 구현 순서(각각 따로 PR)
1. 메타데이터 두 개, 클라이언트 등록, 모델·마이그레이션 (완료: `intro/agents/oauth.py`, 웹은 `/.well-known/oauth-*`를 Django로 프록시, MCP의 401에 `resource_metadata` 추가)
2. 인가·동의 화면과 토큰 교환(PKCE), 401 `WWW-Authenticate` (완료: 웹 `/oauth/authorize`, `GET /api/v1/oauth/client`, `POST /api/v1/oauth/authorize`, `POST /api/agent/oauth/token`. 이 단계의 접근 토큰은 1시간이고 갱신 토큰은 다음 단계. 같은 앱의 새 연결은 이전 연결을 대체하고, 이미 쓴 코드가 다시 오면 그 연결을 폐기한다. 쓰기 범위는 동의 화면에서 직접 체크해야 한다)
3. 갱신 토큰 회전·폐기, 설정 화면의 연결된 앱 목록 (완료: `grant_type=refresh_token`(쓸 때마다 회전, 30일), 이미 쓴 갱신 토큰이 다시 오면 그 앱의 연결 전체 폐기, `POST /api/agent/oauth/revoke`(RFC 7009), 연결된 앱은 설정의 토큰 목록에 "앱 연결(이름)"으로 표시되고 폐기하면 갱신도 막힌다. 앱 연결 토큰은 직접 발급 10개 한도에 세지 않는다)
4. `llms.txt`·문서 갱신, 실제 MCP 클라이언트로 끝에서 끝까지 확인 (완료: `llms.txt`·API README 갱신, 등록 → 동의 → 토큰 → 갱신 → MCP 호출을 한 번에 도는 테스트 `test_oauth_end_to_end_like_an_mcp_client`. 실제 Claude 등 외부 클라이언트와의 연결은 배포 후 사용자가 확인해야 한다.)

### 정해야 할 것
- 클라이언트 동적 등록을 열어 둘지(Claude 등 대부분의 MCP 클라이언트가 필요로 함), 아니면 허용 목록만 둘지. 권장: 동적 등록을 열되 위 제한을 둔다.
- 접근 토큰 1시간·갱신 30일 기본값.

## 다음 단계
- 배포 후 실제 MCP 클라이언트(Claude 등)로 연결 확인
- 필요하면: 사용하지 않는 클라이언트·만료된 코드 정리(주기 작업)
