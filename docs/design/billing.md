# 구독 결제·본인확인·사용량 — 설계

작성 2026-12-09 · 상태: 구현 중(브랜치 `feature/billing`) · 근거: 구독 비즈니스 모델 문서(Claude Docs "intro 구독 비즈니스 모델 설계")

## 0. 한눈에 보기

- 등급은 **Free(기본) · Lite · Frontier**. 가입하면 누구나 Free이고, 화면 어디서나 지금 등급이 보인다.
- 결제는 **토스페이먼츠 하나**로 받는다. 계약 한 번으로 카드와 간편결제(카카오페이·네이버페이·페이코·토스페이 등)를 모두 쓸 수 있다. 간편결제사와 따로 계약하지 않는다.
- 결제 방식은 두 가지다.
  - **한 번 결제(기간권)**: 1개월 또는 3개월. 카드·간편결제·계좌이체 모두 가능. 기간이 끝나면 Free로 돌아간다(자동 결제 없음).
  - **자동 갱신(카드)**: 토스페이먼츠 자동결제(빌링). 카드만 된다. 갱신 7일 전에 알리고, 설정에서 바로 끌 수 있다.
- **본인확인**: 이메일 계정만으로도 결제 자체는 된다(결제 인증은 카드사·간편결제 앱이 한다). 다만 체험 중복·미성년자 결제 분쟁을 막기 위해 **처음 결제하거나 체험을 시작할 때 한 번 휴대폰 본인확인(토스인증)**을 받는다. 저장하는 것은 확인 여부·출생 연도·CI의 해시뿐이다.
- **계정 페이지**(`/settings/billing`, "구독·사용량"): 등급, 기간, 자동 갱신, 오늘·이번 달 AI 사용량, 남은 Frontier 작업, 결제 내역과 영수증, 해지·환불.
- **친구 초대**: 본인확인을 마친 회원은 초대 링크(코드)를 받는다. 친구가 그 링크로 가입하고 휴대폰 본인확인까지 마치면 초대한 회원에게 7일이 더해진다(체험이 끝났으면 Frontier 7일, 체험 중이면 체험 연장, 유료 이용 중이면 기간 연장). 처음 온 사람만 세고 한 사람은 한 번만 센다.
- 결제 대행사 키가 없으면(지금) 결제 API는 "결제 준비 중"으로 답하고, 화면도 그렇게 보인다. 개발·시험용 **가짜 결제·가짜 본인확인**이 있어 로컬에서 전 과정을 돌려 볼 수 있다.

## 1. 요구 사항

| 구분 | 내용 |
| --- | --- |
| 요금제 | Free 0원(AI 하루 5회) · Lite 월 9,900원/3개월 24,900원(고급 자체 모델, 공정 사용 시간당 60·하루 300회) · Frontier 월 19,900원/3개월 49,900원(Lite + 프론티어 작업 월 100회) |
| 체험 | 카드 없이 7일, Frontier 작업 10회, 계정·사람(본인확인 CI)마다 한 번 |
| 친구 초대 | 초대한 친구가 가입(가입 후 7일 안에 코드 입력)하고 본인확인을 마치면 초대한 회원에게 7일. 처음 본인확인한 사람만, 한 사람은 한 번만 |
| 결제 수단 | 카드, 카카오페이, 네이버페이, 페이코, 토스페이(그 밖에 토스페이먼츠 결제위젯이 보여 주는 수단) |
| 환불 | 결제 후 7일 안·유료 기능 미사용이면 전액(갱신 결제 포함). 3개월 결제는 시작된 달을 월 정가로 빼고 환불. 월 결제는 7일·미사용 조건이 아니면 환불 없음 |
| 법 | 자동 갱신 전 고지(여신전문금융업법 시행령, 2021-11-18), 간편한 해지, 청약철회 안내(전자상거래법), 거래 기록 5년 보관, 처리방침에 결제대행사·본인확인기관 표기 |
| 보안 | 시크릿 키·빌링키는 서버만. 금액은 서버가 정하고 승인 전에 다시 비교. 웹훅은 서명 또는 재조회로 검증. 사용자 데이터는 RLS |

## 2. 결제 대행사 조사와 선택

| 후보 | 일반 결제 | 정기(자동) 결제 | 계약 | 판단 |
| --- | --- | --- | --- | --- |
| 토스페이먼츠 | 결제위젯 v2 하나로 카드·간편결제·계좌이체. 간편결제사 개별 계약 불필요 | 카드 빌링(`requestBillingAuth` → 빌링키 → `POST /v1/billing/{billingKey}`). 빌링은 별도 계약·별도 키 세트 | 사업자등록 후 온라인 신청, 심사 | **채택** |
| 카카오페이 직접 | 단건 결제 API | 첫 결제 후 SID로 정기결제 | 카카오페이 가맹 계약(CID) | 보류. 카카오페이 정기결제 요구가 많으면 2단계에서 추가 |
| 네이버페이 직접 | 결제형 독립몰 연동 | 별도 협의 | 네이버페이 가맹 계약 | 보류. 소규모 가맹점은 PG 경유(허브형)가 낫다 |
| PAYCO 직접 | 가능 | 가능 | PAYCO 가맹 계약 | 보류. 토스페이먼츠 간편결제로 충분 |

- 간편결제의 **자동결제**는 토스페이먼츠 빌링 키 발급이 카드(`method: "CARD"`) 기준이라 이번에는 카드만 자동 갱신한다. 간편결제 사용자는 기간권(한 번 결제)을 쓴다.
- **결제 링크(링크페이)** 는 개발 없이 링크를 보내 받는 방식이다. 출시 전 수동 판매용 대안으로만 남기고, 서비스 흐름은 결제위젯으로 한다(링크는 주문·계정 연결과 금액 검증을 서버가 통제하기 어렵다).
- 출처: [토스페이먼츠 서비스(간편결제 일괄 제공)](https://www.tosspayments.com/services), [토스페이먼츠 LLM 빠른 참고](https://docs.tosspayments.com/guides/v2/get-started/llms-quick-reference), [API 레퍼런스](https://docs.tosspayments.com/reference), [키 세트(빌링 별도)](https://www.tosspayments.com/blog/articles/22608), [카카오페이 정기결제 SID(포트원 정리)](https://blog.portone.io/kakaopay/), [네이버페이 허브형·직연동](https://blog.portone.io/opi_naverpay/), [토스인증 본인확인](https://toss.im/tosscert/docs/guides/integration/user), [구독경제 소비자 보호(토스페이먼츠 정리)](https://www.tosspayments.com/blog/articles/semo-15).

## 3. 사용자 인증과 추가로 받을 정보

지금 가입 정보는 이메일(코드 로그인)·패스키·소셜 로그인 식별자뿐이다. 결제를 위해 검토한 결과:

| 정보 | 필요한가 | 결정 |
| --- | --- | --- |
| 이메일 | 갱신 고지·결제 실패·체험 종료 안내 | 이미 있음. 고지 메일은 우리가 보낸다. 토스에는 보내지 않음(영수증은 결제 내역의 영수증 주소) |
| 이름 | 카드 결제에는 불필요(결제창에서 카드사가 인증) | 받지 않음 |
| 휴대폰 번호 | 결제에는 불필요. 고지는 이메일로 충분 | 저장하지 않음(본인확인 때도 번호는 저장하지 않음) |
| 본인확인(CI) | 체험 중복 방지(1인 1회), 미성년자 결제 분쟁 방지(만 19세 미만 결제 제한), 자동결제 부정 사용 방지 | **처음 결제·체험 시작 전에 한 번** 토스인증(표준창). 저장: 확인 시각, 출생 연도, CI의 HMAC 해시 |
| 생년월일 | 연령 확인 | 출생 연도만 저장 |
| 결제수단 정보 | 자동 갱신 | 빌링키만 봉인해 저장. 카드번호는 토스가 마스킹한 값(예: `4330****`)과 카드사만 화면 표시용으로 봉인 저장 |

- 만 19세 미만은 법정대리인 동의 절차가 없어 결제를 막고 안내한다(무료 기능은 그대로).
- 본인확인 결과 CI는 해시로만 남겨, 같은 사람이 다른 계정으로 체험을 또 받는 것을 막는다. 탈퇴해도 체험 사용 여부 해시는 1년 보관(부정 이용 방지, 처리방침에 명시).
- 결제·환불·자동 갱신 변경은 모두 로그인 + CSRF. 재인증(최근 5분)은 요구하지 않는다: 결제수단 인증은 결제창에서 카드사·간편결제 앱이 하고, 세션을 훔쳐도 할 수 있는 일은 "본인 카드로 본인 구독 결제"와 "원래 결제수단으로 환불"뿐이라 재인증의 이득보다 이탈 비용이 크다. 저장된 빌링키는 정기 작업만 쓰고 API로는 금액·대상을 바꿀 수 없다.
- 토스페이먼츠에 보내는 값: 주문 번호, 금액, 주문명, `customerKey`(무작위 32자, 이메일·회원 번호 아님). 이름·이메일·전화번호는 보내지 않는다.

## 4. 구성 요소

```
웹(Next.js 정적) ── /pricing ─ /checkout ─ /checkout/success|fail ─ /settings/billing
   │  토스 결제위젯 SDK(js.tosspayments.com/v2/standard) · 토스인증 표준창(새 창)
   ▼
API(Django Ninja) /api/v1/billing/*
   ├─ plans.py         요금제 카탈로그(웹 plans.json과 같은 값, 테스트로 대조)
   ├─ entitlements.py  지금 등급·남은 사용량·AI 허용 여부(기본 Free)
   ├─ usage.py         AI 사용 기록(본문 없이 작업·등급·원가 추정)
   ├─ identity.py      본인확인 제공자(toss_cert | fake)
   ├─ gateway.py       결제 대행사(toss | fake): 승인·조회·빌링키·자동결제·취소
   ├─ service.py       주문·승인·자동결제·갱신·해지·환불 규칙
   ├─ api.py           엔드포인트
   ├─ webhook.py       토스 웹훅(서명 확인 + 재조회)
   └─ management/commands/billing_run.py  갱신·고지·만료(매시간 cron)
```

## 5. 데이터 모델

사용자 소유(RLS, `OwnedModel`):

| 모델 | 주요 필드 | 비고 |
| --- | --- | --- |
| `Subscription` | plan(free·lite·frontier), period(month·quarter), status(active·past_due·canceled·expired), auto_renew, current_period_start/end, trial_started_at/ends_at, customer_key, secret(봉인: billingKey, 카드사·마스킹 번호), retry_count, bonus_days(체험 전에 받은 초대 보상) | 회원당 한 행. 없으면 Free |
| `Payment` | order_id(유일), kind(one_time·billing_first·renewal), plan, period, amount, status(pending·done·failed·canceled·partial_canceled), method, easy_pay_provider, payment_key, approved_at, refunded_amount, receipt_url, failure_code | 결제 시도마다 한 행 |
| `UsageEvent` | task(draft·feedback·recommend·translate), tier(basic·advanced·frontier), route(별칭), status(ok·fallback·error), latency_ms, chars_in/out, est_cost_krw, counted(free_daily·frontier) | 본문·프롬프트 없음 |
| `IdentityVerification` | provider, verified_at, birth_year, ci_hash | 회원당 한 행 |

전역(소유자 RLS 없음, 개인정보 없음):

| 모델 | 용도 |
| --- | --- |
| `BillingClock` | owner_id, period_end, auto_renew, trial_ends_at, notice 상태. 갱신 작업이 RLS 밖에서 "누구를 처리할지"만 찾는다. 실제 처리는 `owner_scope(owner)` 안에서 |
| `LedgerEntry` | order_id, payment_key, owner_id(탈퇴 시 NULL), amount, refunded, method, status, approved_at. 웹훅이 주문 주인을 찾는 색인 + 전자상거래법 5년 보관 장부(이름·연락처 없음) |
| `IdentityKey` | ci_hash(유일), owner_id(탈퇴 시 NULL), trial_used_at, referred_at. 1인 1체험, 초대받은 친구로 한 번만 셈 |
| `ReferralCode` | owner_id(회원당 하나, 탈퇴 시 삭제), code(8자, 유일). 친구가 입력한 코드로 초대한 회원을 찾는다 |
| `Referral` | invitee_id(계정당 한 행, 탈퇴 시 NULL), inviter_id(탈퇴 시 NULL), code, status(pending·rewarded·rejected), reason, reward_days, rewarded_at. 두 계정에 걸치므로 전역. API는 요청한 회원의 행만 돌려준다 |

## 6. 흐름

### 6.1 한 번 결제(기간권: 카드·간편결제)

1. `/pricing` 카드에서 "Lite 결제" → `/checkout?plan=lite&period=month`.
2. 본인확인이 안 됐으면 토스인증 표준창 → `POST /billing/identity/complete`.
3. `POST /billing/orders {plan, period}` → 서버가 금액·`orderId`(`intro-` + UUIDv7 32자)·주문명·`customerKey`를 만들어 `Payment(pending)`과 `LedgerEntry`에 저장하고 클라이언트 키와 함께 돌려준다.
4. 웹이 결제위젯(`widgets({customerKey})` → `setAmount` → `renderPaymentMethods` → `renderAgreement`)을 그리고 `requestPayment({orderId, orderName, successUrl, failUrl})`.
5. 성공 리다이렉트 `/checkout/success?paymentKey&orderId&amount` → `POST /billing/orders/confirm`.
6. 서버: 주문 주인·상태·**저장된 금액과 같은지** 확인 → `POST /v1/payments/confirm`(`Idempotency-Key` = 주문별 고정 UUID) → `DONE`이면 결제 완료, 구독 기간 시작(같은 등급이면 기간 연장), 감사 기록.
7. 실패 리다이렉트는 승인을 부르지 않고 안내만 한다.

### 6.2 자동 갱신(카드 빌링)

1. `/checkout?plan=frontier&period=month&mode=auto` → 본인확인 → `POST /billing/auto/start` → `customerKey`, 빌링용 클라이언트 키.
2. `payment({customerKey}).requestBillingAuth({method: "CARD", successUrl, failUrl})`.
3. `/checkout/success?mode=auto&authKey&customerKey` → `POST /billing/auto/complete {authKey, customerKey, plan, period}`(customerKey가 이 계정 값과 다르면 400 `customer_mismatch`).
4. 서버: `POST /v1/billing/authorizations/issue` → 빌링키 봉인 저장 → 첫 결제 `POST /v1/billing/{billingKey}`(시간 제한 60초) → 구독 시작(auto_renew).
5. 같은 등급을 한 번 결제로 쓰는 중에 자동 갱신을 켜면 카드만 등록하고, 지금 기간이 끝날 때 첫 자동 결제를 한다.
6. `billing_run`이 기간 끝에 같은 금액으로 결제. 실패하면 past_due로 1일 뒤, 다시 2일 뒤 시도(총 3번)하고, 그래도 실패하면 만료 → Free. **다시 시도하는 동안(최대 3일)은 혜택을 유지**하고, 실패·만료는 메일로 알린다.

### 6.3 체험

`POST /billing/trial` → 결제와 본인확인이 모두 켜져 있어야 함(아니면 503 `trial_unavailable`), `IdentityKey.trial_used_at`가 비어 있어야 함 → 7일, Frontier 작업 10회. 끝나기 2일 전 고지. 자동 결제 없음. 체험 중 유료로 결제하면 체험은 그 자리에서 끝난다.

### 6.4 친구 초대

1. 코드: 본인확인을 마친 회원이 `GET /billing/referral`을 처음 부르면 만든다(`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` 중 8자, 0·O·1·I 없음). 화면은 `ABCD-EFGH`로 보여 주고 링크는 `/auth/signup?invite=ABCDEFGH`.
2. 입력: 가입 화면이 링크의 코드를 채워 둔다(직접 입력도 됨, 선택). 이메일 가입은 가입을 마친 직후, 소셜 가입은 돌아온 직후(코드는 그 탭의 sessionStorage에 1시간) `POST /billing/referral/redeem`. 가입 후 `redeem_days`(7일) 안에 계정마다 한 번, 회원당 시간당 10번까지(코드 맞혀 보기 방지). 입력되면 체험 화면으로 보낸다. 틀린 코드는 설정 › 구독·사용량 › 친구 초대에서 고쳐 입력한다.
3. 판정: 친구가 본인확인을 마칠 때(`complete_identity`) 또는 이미 마쳤으면 입력할 때 한다. 보상하는 조건은 모두 맞아야 한다.
   - 그 CI의 `IdentityKey`가 이 계정 것이고 가입 뒤에 만들어졌다(다른 계정·탈퇴한 계정으로 이미 확인한 사람이 아니다) → 아니면 `person_seen`.
   - 초대받은 친구로 센 적이 없다(`referred_at`을 조건부 UPDATE로 채워 동시에 두 계정으로 와도 한 번만) → 아니면 `person_counted`.
   - 초대한 회원과 다른 사람이다(CI 비교) → 아니면 `same_person`. 초대한 회원이 탈퇴했으면 `inviter_gone`.
4. 보상(`grant_days`, 초대한 회원의 RLS 범위에서 하고 요청한 회원으로 되돌린다): 유료(active·past_due) → 기간 끝(=다음 자동 결제일)을 7일 미룬다(past_due는 active로) · 체험 중 → 체험 끝을 7일 미룬다 · 체험을 이미 썼으면 지금부터 Frontier 7일 · 체험 전이면 `bonus_days`에 쌓아 체험을 시작할 때 더한다(체험 기회를 대신 쓰지 않음). 체험 기간이 늘면 프론티어 작업도 7일마다 10회씩 는다. 커밋된 뒤 초대한 회원에게 메일(친구가 누구인지는 쓰지 않음).
5. 결제와 본인확인이 모두 켜져 있을 때만 연다(체험과 같은 조건, 아니면 503 `referral_unavailable`). 받을 수 있는 보상의 상한은 두지 않았다. 필요하면 `plans.json`의 `referral`에 상한을 더한다.

### 6.5 해지·환불

- `POST /billing/auto-renew {enabled:false}`: 다음 갱신을 하지 않는다. 기간 끝까지는 그대로 쓴다.
- `GET /billing/refund-quote` → 환불 가능 금액과 이유. `POST /billing/refund` → `POST /v1/payments/{paymentKey}/cancel {cancelReason, cancelAmount}` → 구독 즉시 종료 → Free.
- 환불 규칙: 결제 후 7일 안 + 그 결제 이후 유료 등급 사용 기록(UsageEvent의 advanced·frontier) 없음 → 전액. 3개월 결제는 `결제액 − 시작된 달 수 × 월 정가`(0원 미만이면 0). 월 결제는 그 밖에 환불 없음.

### 6.6 웹훅

`POST /api/v1/billing/webhook`(로그인·CSRF 없음): `PAYMENT_STATUS_CHANGED`만 다룬다. 결제 상태 웹훅에는 서명이 없을 수 있어 **본문을 믿지 않고** `paymentKey`로 토스 API를 다시 조회해 그 결과만 쓴다(서명 헤더가 오고 `INTRO_TOSS_WEBHOOK_SECRET`이 있으면 서명도 확인). 장부(`LedgerEntry`)에 없는 주문, 장부의 paymentKey와 다른 키는 200으로 무시한다. 장부로 주인을 찾아 `owner_scope` 안에서 상태를 맞춘다(상점관리자에서 취소된 결제 → 구독 종료). 같은 이벤트가 여러 번 와도 결과가 같다. IP당 분당 600회 제한.

## 7. 등급·사용량 규칙(entitlements)

| 등급 | AI 허용 | 라우팅 별칭 |
| --- | --- | --- |
| Free | 하루 5회(한국 시간 자정 기준, 모든 AI 작업 합산) | `basic` |
| Lite | 시간당 60회, 하루 300회 | `advanced` |
| Frontier | Lite와 같음. 초안·피드백은 남은 프론티어 작업이 있으면 `frontier`, 없으면 `advanced` | `frontier` / `advanced` |
| 체험 | 7일 동안 Frontier와 같음, 프론티어 작업 10회(친구 초대로 늘면 7일마다 10회 더) | 〃 |

- AI 뷰는 `intro/billing/gate.py`의 `admit(user, task)`로 들어온다: ① 등급과 상관없는 시간당 안전 한도(`allow_ai`, `INTRO_AI_RATE_LIMIT_PER_HOUR` 기본 120) → ② 등급 한도 확인 → ③ 받은 요청을 바로 1회로 기록(동시 요청으로 한도를 넘기지 못하게, PostgreSQL에서는 회원별 advisory lock) → 끝나면 `settle`로 결과(ok·error)·지연·출력 글자 수를 채운다. 실패(error)는 횟수에서 빠진다. 한도에 걸리면 429 `{detail, code: daily_limit|hourly_limit, plan}`.
- **등급 한도는 결제를 켠 뒤(`INTRO_BILLING_PROVIDER`가 fake·toss)에만 적용**한다. 꺼져 있는 출시 전에는 안전 한도만 쓰고 사용 기록은 그대로 남긴다(사용량 화면·원가 추정용).
- UsageEvent에는 본문·프롬프트를 넣지 않는다: 작업 종류, 단계, 등급, 경로(제공자 이름), 상태, 지연, 입력·출력 글자 수, 추정 원가.
- 별칭별 실제 모델은 0단계 라우팅(`INTRO_LLM_ROUTES`)이 정한다. 사용자에게 모델 이름은 보이지 않는다.

## 8. API

| 메서드·경로 | 로그인 | 설명 |
| --- | --- | --- |
| `GET /billing/plans` | 아니오 | 요금제 카탈로그 |
| `GET /billing/config` | 아니오 | 결제 사용 가능 여부, 제공자(toss·fake·off), 클라이언트 키 |
| `GET /billing/me` | 예 | 등급·기간·자동 갱신·체험·본인확인·사용량 요약(기본 Free) |
| `GET /billing/payments` | 예 | 결제 내역(영수증 주소 포함) |
| `POST /billing/identity/start`, `POST /billing/identity/complete` | 예 | 본인확인 |
| `POST /billing/trial` | 예 | 체험 시작 |
| `POST /billing/orders`, `POST /billing/orders/confirm` | 예 | 한 번 결제 |
| `POST /billing/auto/start`, `POST /billing/auto/complete` | 예 | 자동 갱신 등록·첫 결제 |
| `POST /billing/auto-renew` | 예 | 자동 갱신 켜기·끄기 |
| `GET /billing/refund-quote`, `POST /billing/refund` | 예 | 환불 |
| `GET /billing/referral` | 예 | 내 초대 코드(본인확인 뒤)·초대 현황·체험 전 보너스·내가 입력한 코드와 결과 |
| `POST /billing/referral/redeem` | 예 | 받은 초대 코드 입력(띄어쓰기·하이픈·소문자 허용) |
| `POST /billing/webhook` | 아니오(서명·재조회) | 토스 웹훅 |

오류 본문은 `{"detail": 안내 문장, "code": 코드}`: 결제 꺼짐 503 `billing_unavailable` · 체험 불가 503 `trial_unavailable` · 본인확인 필요 403 `identity_required` · 만 19세 미만 403 `minor` · 금액 불일치 400 `amount_mismatch` · 다른 계정의 customerKey 400 `customer_mismatch` · 대행사 거절 402 `payment_failed`/`card_register_failed` · 다른 등급 이용 중 409 `plan_conflict` · 체험 이미 사용 409 `trial_used` · 처리된 주문 409 `order_closed` · 환불 불가 409 `not_refundable` · 친구 초대 꺼짐 503 `referral_unavailable` · 없는 코드 404 `referral_invalid` · 이미 입력 409 `referral_used` · 입력 기간 지남 409 `referral_expired` · 내 코드 409 `referral_self` · 입력 횟수 초과 429 `referral_rate_limited`.

내 데이터 내보내기(`POST /me/export`)에 `billing`(구독·결제 내역·본인확인 연도·AI 사용 기록 최근 5,000건, 초대 코드와 초대 기록 — 친구가 누구인지는 빼고)을 넣는다. 빌링키는 넣지 않는다. 탈퇴하면 소유 데이터는 지워지고 장부는 주인 없이(금액·일시·수단만) 5년 보관된다. 남은 구독 기간은 사라지므로, 탈퇴 화면은 환불 가능 금액이 있으면 먼저 환불하라고 안내한다.

## 9. 화면

- **요금제** `/pricing`(로그인 없이): 화면 폭을 채우는 3열 카드(Free·Lite·Frontier, 가운데 Lite 강조 대신 Frontier "가장 많이 찾는" 표시는 하지 않음 — 실제 데이터가 없으므로), 월·3개월 전환(3개월은 월 환산 가격과 할인율), 카드마다 제공 내용 목록, 결제 버튼, 아래에 등급 비교 표·환불·자동 갱신 안내·자주 묻는 질문.
- **결제** `/checkout`: 주문 요약 → 결제 방식(한 번 결제 / 자동 갱신) → 본인확인 → 약관 동의(자동 갱신이면 "매월 ○일 ○원 자동 결제" 별도 체크) → 결제위젯.
- **결과** `/checkout/success`, `/checkout/fail`.
- **구독·사용량** `/settings/billing`: 등급 배지, 기간·다음 결제일, 자동 갱신 스위치, 사용량 막대(오늘 AI, 이번 달 Frontier), 친구 초대(내 코드·링크 복사·공유·현황, 새 회원의 코드 입력), 본인확인 상태, 결제 내역·영수증, 환불 견적과 요청. 체험이 끝난 Free 회원에게는 "친구 초대하고 7일 더"를 보여 준다.
- **회원가입** `/auth/signup?invite=코드`: 초대 안내와 코드가 채워진 "초대 코드(선택)" 칸. 형식이 틀리면 가입 전에 알린다.
- 사이드바 계정 영역과 설정에 등급 배지(Free 기본).

## 10. 설정(환경 변수)

`INTRO_BILLING_PROVIDER`(off·fake·toss, 기본 off) · `INTRO_TOSS_CLIENT_KEY` · `INTRO_TOSS_SECRET_KEY` · `INTRO_TOSS_BILLING_CLIENT_KEY` · `INTRO_TOSS_BILLING_SECRET_KEY` · `INTRO_TOSS_WEBHOOK_SECRET` · `INTRO_IDENTITY_PROVIDER`(off·fake·toss_cert) · `INTRO_TOSS_CERT_CLIENT_ID` · `INTRO_TOSS_CERT_CLIENT_SECRET` · `INTRO_IDENTITY_PEPPER`(CI 해시용 비밀값). fake는 DEBUG 또는 테스트에서만 켜진다.

## 11. 출시 전 할 일(코드 밖)

1. 사업자등록·통신판매업 신고 → 토스페이먼츠 전자결제 신청(일반 결제 + 간편결제 + 자동결제), 토스인증 이용 계약.
2. 상점관리자에서 웹훅 주소 등록, 라이브 키를 서버 비밀 저장소에.
3. 약관(유료 서비스·환불·자동 갱신)과 처리방침(토스페이먼츠·토스인증, 보관 기간) 확정 공지.
4. 푸터에 사업자 정보(상호·대표자·사업자등록번호·통신판매업 신고번호·주소·연락처).
5. `billing_run`을 매시간 실행하는 cron(`python manage.py billing_run`, `--dry-run`으로 할 일만 확인).
6. 토스인증 결과 복호화(세션 키) 연결: `TossCertProvider.result()`는 계약 후 받는 키로 마무리한다. 그 전에는 `INTRO_IDENTITY_PROVIDER=off`(결제는 되고 체험은 닫힘).

## 12. 남은 일(코드)

- 정기 작업이 탈퇴 1년 지난 체험 해시와 5년 지난 장부를 지우게 하기, UsageEvent 보관 기한(13개월) 정리 — RLS 때문에 회원별 `owner_scope` 또는 BYPASSRLS 유지보수 역할로 실행.
- 0단계 라우팅: `docs/design/llm-routing.md`(`INTRO_LLM_ROUTES`, `Decision.tier`로 경로 선택, 예비 경로면 `settle(fallback=True)`).
