# 채용 사이트 가입·로그인 탭

> 요청: 각 채용 사이트에 대신 가입·로그인할 수는 없으니, 사이트를 모아 두고 누르면 가입 페이지로 가게 하고,
> 가입·로그인했는지를 Intro가 알 수 있게 한다.

## 1. 원칙

- Intro는 다른 사이트에 **대신 가입하거나 로그인하지 않는다.** 버튼은 그 사이트 페이지를 새 탭(`rel="noopener noreferrer"`)으로 열 뿐이다.
- 다른 사이트의 아이디·비밀번호·쿠키는 **받을 칸 자체가 없다.** 서버 스키마는 `extra="forbid"`라서 모르는 키가 오면 422로 막는다.
- 서버가 채용 사이트를 긁지 않는다. 로그인 여부는 사용자가 그 탭에서 연결 확장 아이콘을 눌렀을 때만, 그 탭 안에서 확인한다.
- 확인한 주소만 바로 연다. 확인하지 못한 곳은 사이트 첫 화면을 열고 "첫 화면에서 회원가입하거나 로그인하세요"라고 안내한다.

## 2. 사이트 목록(`apps/web/public/bridge/job-sites.json`)

웹과 연결 확장이 같은 파일을 쓴다. 사이트마다 아래 칸을 더했다.

| 칸 | 뜻 |
|---|---|
| `account` | `site`(사이트 계정 하나) · `optional`(지원에는 없어도 됨, 있으면 내역을 모아 봄) · `per-company`(회사마다 계정) · `none`(계정 없이 지원) |
| `accountName`, `accountNameEn` | 계정 이름(예: 사람인 통합 계정, リクルートID, My CareerID) |
| `home` | 가입·로그인 버튼이 있는 첫 화면 |
| `signup`, `login` | 확인한 가입·로그인 주소. 모르면 빈 값 |
| `accountNote`, `accountNoteEn` | 짧은 안내(doda는 이메일이 회원 ID, Workday는 회사마다 계정 등) |

2026-12-11에 각 사이트 첫 화면(또는 회원가입 첫 화면)의 링크를 직접 열어 확인한 주소.
링크가 스크립트 버튼인 곳(원티드·KOREC·리쿠나비·MyGreenhouse)은 사용자의 Chrome에서 버튼을 눌러 이동한 주소를 확인했다.

| 사이트 | 회원가입 | 로그인 |
|---|---|---|
| 원티드 | Wanted OneID 한 화면: `id.wanted.co.kr/login?service=wanted&before_url=…` | (같은 화면) |
| 사람인 | `/zf_user/member/registration/join` | `/zf_user/auth` |
| 잡코리아 | `/Join/M_Regist` | `/Login/Login_Tot.asp?rDBName=GG&re_url=/`(개인회원 GG, 기업회원은 GI) |
| 마이나비2028 | `/28/pc/registtop/displayRegistTop/index`(My CareerID 등록부터) | `/28/pc/common/displayRelayScreen/displayForLogin` |
| KOREC | `app.korec.kr/register` | `app.korec.kr/login` |
| マイナビ転職 | `/registration-form/` | `/login/` |
| doda | `/dcfront/member/memberRegist/?entry_id=26&carry_id=5000000509&carry_class=k` | `/dcfront/login/login/?url=/index.html` |
| MyGreenhouse | 이메일 보안 코드 한 화면: `my.greenhouse.io/users/sign_in` | (같은 화면) |
| LinkedIn | `/signup`(외부 안내 글로 확인) | `/uas/login`(LinkedIn 도움말) |

- 가입과 로그인이 한 화면이면(`signup`과 `login`이 같으면) 버튼 하나('회원가입·로그인')만 보인다.
- 클릭 추적용 `usrclk` 값은 뺐다(그 사이트 안의 버튼 위치 이름이라 Intro에서 쓰면 틀린 값이 된다). 원티드 OneID의 `client_id`·`message_key`는 빼도 같은 화면이 열리는 것을 확인했다.
- 리쿠나비: 첫 화면 버튼이 리쿠르트ID(`point.recruit.co.jp`) 화면으로 넘어가는데, 주소에 방문마다 바뀌는 값(`state`)이 들어 있어 바로 열 수 없다 → 첫 화면을 열고 안내한다.
- 인크루트와 LinkedIn 첫 화면은 사이트가 자동 접근을 막아(robots) 확인하지 않았다. 인크루트는 첫 화면을 연다.
- 마이나비는 해마다 주소가 바뀐다(`/2028/`, `/28/`). 졸업 연도가 바뀌면 이 표를 고친다.

사이트가 주소를 바꾸면 이 표와 `job-sites.json`만 고치면 된다(단위 시험이 주소가 그 사이트 도메인 안에 있는지 본다).

- 기록하는 곳(11): 원티드, 사람인, 잡코리아, 인크루트, 마이나비, KOREC, 리쿠나비, 마이나비 전직, doda, Greenhouse(MyGreenhouse, 선택), LinkedIn.
- 안내만 하는 곳(2): Workday(회사마다 Candidate Home 계정), Lever(보통 계정 없이 공고 페이지에서 지원).

## 3. 화면(`/job-sites?view=accounts`)

- 채용 사이트 화면 위에 버튼 모양 전환(`지원서 작성` / `가입·로그인 n/11`). 밑줄 링크는 쓰지 않는다.
- 두 화면은 함께 붙어 있고(`hidden`), 지원서 작성 대기 중에 가입 탭으로 가도 진행 상태가 남는다.
- 사이트마다: 이름·계정 이름·도메인, 상태 칩, `회원가입`/`로그인`(또는 `사이트 열기`) 버튼, `가입했어요` 토글(`aria-pressed`).
- 상태: 아직 안 함 → 가입 페이지 열어 봄 → 가입함 → 로그인 확인됨(시각) / 로그아웃 상태(시각).
- 확장이 연결되지 않았으면 "로그인 상태까지 확인하려면 연결 확장 0.11.0이 필요해요"와 다운로드 버튼을 보인다.

## 4. 저장(`BankDocument` kind `accounts`)

- 웹: `account-store.ts`의 `createBrowserDocStore`(로컬 키 `intro.job-sites.accounts.v1`, 서버 `/vault/bank/accounts`). 로그아웃 상태는 이 브라우저에만, 로그인하면 계정에 봉인.
- 형식: `{"accounts":[{"site","state":"opened"|"joined","session":""|"in"|"out","checked","updated"}]}`, 최대 50개, 사이트마다 하나.
- 규칙(`job-site-accounts.ts`, 순수 함수라 단위 시험):
  - 가입·로그인 버튼을 누르면 `opened`(이미 기록이 있으면 그대로).
  - `가입했어요`를 켜면 `joined`, 끄면 그 사이트 기록을 지운다.
  - 확장 확인이 `in`이면 `joined`로 올리고, `out`이면 가입 기록은 남긴 채 로그아웃 상태를 적는다. 같거나 이른 시각의 확인은 건너뛴다.
  - 바뀐 것이 없으면 같은 배열을 돌려줘 저장 요청을 만들지 않는다.
- 서버: `GET/PUT /api/v1/vault/bank/accounts`(operationId `getBankAccounts`·`saveBankAccounts`). 버전 충돌·용량·빈도 제한·RLS는 보관함 항목과 같다.
  감사 기록에는 `count`·`joined`·`signed_in` 숫자만 남기고 사이트 이름은 남기지 않는다. 내 데이터 내보내기에 `job_site_accounts`로 들어간다.

## 5. 연결 확장 0.11.0

- 채용 사이트 탭에서 아이콘을 누르면 `job-sites.json`으로 사이트를 찾고(도메인·별칭), `account`가 `site`·`optional`이면 그 탭에 `introSessionHint`를 넣는다.
- `introSessionHint`는 링크·버튼·메뉴 항목의 이름표(24자 이하)만 본다.
  - `로그아웃`·`ログアウト`·`Log out`·`Sign out`이 있으면(숨은 메뉴여도) `in`.
  - 그런 것이 없고 보이는 `로그인`·`ログイン`·`Sign in`·`회원가입/로그인`이 있으면 `out`.
  - 둘 다 아니면 빈 값(기록하지 않음). 페이지 글·이름·아이디는 돌려주지 않는다.
- 결과는 `chrome.storage.session`의 `account:<siteId>`에 `{siteId, session, checked}`로 두고(브라우저를 닫으면 사라짐), `status` 응답의 `accounts`로 연결한 Intro 탭에만 준다.
- Intro와 아직 연결하지 않았으면 배지 `확인`, 연결했으면 기존처럼 지원서 탭으로도 연결한다(지원서를 연결할 때마다 로그인 확인도 같이 된다).
- 0.10.0 이하 확장은 `accounts`를 보내지 않으므로 웹은 빈 목록으로 다룬다.

## 6. 시험

- API: `tests/test_bank.py`(저장·버전·감사 숫자만·비밀번호 칸 거절·사이트 중복 거절·내보내기), `tests/test_openapi.py`(작업 이름).
- 웹 단위: `src/lib/job-site-accounts.test.ts`(목록 칸, 버튼 주소, 상태 전이, 확장 확인 반영, 저장 형식).
- 브라우저: `tests/browser/job-site-accounts.spec.mjs`(로그인 확인 표시, 새 탭 열기 기록, 가입했어요 토글, 로그아웃 상태, 확장 없음 안내, 밑줄 없음, worker.js의 `introSessionHint` 6가지 화면).
