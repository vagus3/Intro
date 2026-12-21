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

## 다음 단계
- 설정 화면: 쓰기 범위 선택(경고 포함)과 "에이전트 변경 되돌리기" 목록
- (선택) OAuth 위임
