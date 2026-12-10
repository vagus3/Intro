# AI 단계별 경로(0단계 라우팅) — 설계

요금제 단계(Free=`basic`, Lite=`advanced`, Frontier=`frontier`)마다 어느 모델로 보낼지 정하고, 앞 경로가 안 되면 다음 경로로 넘긴다. 맥 미니(로컬 LLM)를 1순위로, 호스팅 API를 예비로 두는 구성을 위한 것이다. 코드: `apps/api/intro/ai/routing.py`.

## 1. 흐름
1. AI 뷰가 `intro/billing/gate.py`의 `admit()`으로 들어오면 등급에 맞는 단계(`Decision.tier`)가 정해진다.
2. `get_route(tier)`가 그 단계의 경로 목록으로 `RoutedProvider`를 만든다(요청마다 하나).
3. 경로를 차례로 시도한다. **첫 글자가 나오기 전의 실패**(연결 실패, HTTP 오류, 첫 글자 시간 초과, 빈 응답)만 다음 경로로 넘긴다. 글자가 나오기 시작한 뒤 끊기면 넘기지 않는다(이미 화면에 보낸 글을 되돌릴 수 없음).
4. 실패한 경로는 `cooldown`초(기본 60) 동안 건너뛴다(캐시 키 `llm:down:<이름>`). 맥 미니가 꺼져 있을 때 요청마다 연결 시간을 기다리지 않는다. 모두 쉬는 중이면 그래도 차례로 시도한다.
5. 끝나면 사용 기록(`UsageEvent.route`)에 실제로 답한 경로 이름을, 예비 경로였으면 `status=fallback`을 남긴다. 응답의 `provider` 값은 단계 이름(basic·advanced·frontier)이라 모델·경로 이름이 화면에 드러나지 않는다.

## 2. 설정 `INTRO_LLM_ROUTES`(JSON)
```json
{
  "basic": [
    {"name": "macmini", "base_url": "http://mac-mini.<tailnet>.ts.net:1234/v1", "model": "gemma-4-26b-a4b",
     "connect_timeout": 2, "first_token_timeout": 15, "timeout": 60},
    {"name": "hosted-small", "base_url": "https://api.<provider>/v1", "model": "<small-model>",
     "api_key_env": "INTRO_LLM_KEY_HOSTED"}
  ],
  "advanced": [ ... ],
  "frontier": [ ... ]
}
```
- `kind`: `openai_compatible`(기본, `/chat/completions` 스트리밍: LM Studio·vLLM·Ollama·OpenAI 호환 API) 또는 `fake`(테스트).
- 키는 JSON에 넣지 않는다. `api_key_env`에 환경 변수 이름만 적는다(`api_key`를 넣으면 설정 오류).
- 시간 제한: `connect_timeout`(기본 3초) — 닿지 못하면 빨리 포기, `first_token_timeout`(기본 30초) — 연결은 됐지만 첫 글자가 늦으면 포기(대기열이 길거나 모델이 멈춤), `timeout`(기본 60초) — 그 밖의 읽기 간격.
- 단계에 경로가 없으면 아래 단계를 쓴다(frontier → advanced → basic). `INTRO_LLM_ROUTES`가 비어 있으면 기존 단일 제공자(`INTRO_LLM_PROVIDER`)를 그대로 쓴다.

## 3. 맥 미니 1순위 구성 권장값
- LM Studio 헤드리스 서버 + Tailscale(공개 포트 없음). API 서버에서 맥 미니로만 접속.
- `basic`·`advanced`: 맥 미니 → 호스팅 소형/중형 모델. `connect_timeout` 2초, `first_token_timeout` 15초.
- `frontier`: 호스팅 프론티어 모델만(맥 미니로는 품질을 맞추기 어려움).
- 처리방침: 호스팅 API를 예비로 쓰는 동안은 처리방침에 제공자·처리 국가·보내는 항목을 적는다(`docs/01-security.md` 원칙). 보내기 전 개인정보 가림은 경로와 상관없이 그대로다.

## 4. 남은 일
- 경로별 성공률·지연을 사용 기록으로 집계하는 관리자 화면.
- 맥 미니 상태 확인(`/v1/models`)을 주기적으로 해서 쉬는 시간을 미리 정하기.
