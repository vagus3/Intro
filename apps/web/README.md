# apps/web — Next.js (UI 시안 + BFF)

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 글자수 TS 폴백을 공용 벡터(fixtures/)로 검증
npm run lint
npm run build
```

- 화면 목록과 디자인 토큰: [docs/02-ui-design.md](../../docs/02-ui-design.md)
- `/api/v1`, `/_allauth`, `/accounts` 요청은 `next.config.ts`의 `rewrites`가 Django(`API_ORIGIN`)로 넘깁니다. 브라우저는 같은 출처로만 통신합니다.
- Rust WASM 글자수 엔진: `rustup target add wasm32-unknown-unknown && cargo install wasm-pack` 후 `npm run build:wasm`, `NEXT_PUBLIC_TEXTRULES_WASM=1 npm run dev`
- 정적 미리보기: `STATIC_EXPORT=1 npx next build` → `out/`에 서버 없이 열리는 화면 묶음이 생깁니다(API 연결·보안 헤더 제외, Cache Components 끔).
- 이 Next.js 버전은 `node_modules/next/dist/docs/`에 버전별 문서가 들어 있습니다(`AGENTS.md` 참고).

### 로그인·회원가입·탈퇴

화면은 Django 인증 API(django-allauth 헤드리스)에 연결돼 있어 API를 함께 띄우면 실제로 동작합니다. API가 없으면(정적 배포·Vercel 등) 화면에 "로그인 서버에 연결할 수 없어요"가 나오고, 로그인 없이 이 브라우저 저장 방식으로 계속 쓸 수 있습니다.

1. `apps/api`에서 루트 README의 "2) 백엔드까지" 순서로 API를 띄웁니다(`runserver 127.0.0.1:8000`).
2. 여기서 `npm run dev` 후 **http://localhost:3000** 으로 엽니다. 127.0.0.1로 열면 CSRF 출처와 패스키 주소가 맞지 않습니다.
3. 개발 중 확인 코드 메일은 API 터미널에 출력됩니다(`DJANGO_EMAIL_BACKEND` 기본값이 console). 운영에서는 SMTP 등으로 바꾸세요.

| 경로 | 내용 |
|---|---|
| `/auth/signup` | 이메일 확인 코드로 가입(약관·개인정보 필수 동의), 소셜 계정으로 시작 |
| `/auth/login` | 이메일 코드·패스키·소셜 로그인. 패스키를 등록한 계정은 이메일 코드·소셜 로그인 뒤 패스키나 복구 코드로 한 번 더 확인 |
| `/settings/account` | 패스키 등록·삭제, 복구 코드, 로그아웃, 탈퇴(이메일 코드나 패스키로 본인 확인 → 키 파기 후 계정 삭제, 이 브라우저의 이력서·첨부 파일도 함께 삭제 선택) |

- 소셜 로그인 버튼은 `apps/api/.env`에 `OAUTH_KAKAO_*`, `OAUTH_NAVER_*`, `OAUTH_GOOGLE_*` 값이 있는 제공자만 보입니다. 각 개발자 콘솔에 리디렉션 URI `http://localhost:3000/accounts/{kakao|naver|google}/login/callback/`을 등록하세요(운영은 서비스 도메인으로).
### 이력서 저장 위치

| 데이터 | 로그아웃 | 로그인 |
|---|---|---|
| 이력서 원본 | 이 브라우저의 `intro.resume.source.v1` | 서버에 암호화해 저장(`/api/v1/vault/resume/source`). 이 브라우저에는 쓰지 않음 |
| 일본어판 | 이 브라우저의 `intro.resume.ja.v1` | 서버에 암호화해 저장(`/api/v1/vault/resume/ja`) |
| 첨부 파일 | 이 브라우저(IndexedDB) | 이 브라우저(서버로 보내지 않음) |

- 로그인 전에 이 브라우저에 쓴 이력서는 "계정에 올리기"를 눌러야만 계정으로 옮깁니다. 저장하지 못한 변경은 저장 상태와 경고로 표시하고, 로그아웃 때 확인 창을 띄웁니다.
- 다른 탭에서 같은 이력서를 바꾸면 409 충돌로 알리고, 아무것도 덮어쓰지 않은 채 두 값 중 고르게 합니다.
- 번역을 요청하면 저장되기 전 최신 인적 사항을 먼저 저장합니다. 번역 글은 로그인 상태에서 계정의 일본어판에 저장됩니다.
- 자세한 규칙은 [docs/design/resume-data.md](../../docs/design/resume-data.md)와 [ADR-0007](../../docs/adr/0007-server-resume-storage.md)을 보세요.


### 지원서 연결 확장

`/dashboard`에 이력서를 저장한 뒤, PC Chrome에 연결 확장 0.8.0을 설치하고 `/job-sites` 탭에서 확장 아이콘을 누르세요. 이전 버전을 사용 중이면 새 ZIP을 풀어 확장을 갱신하세요.

1. 사이트 카드에서 **작성 → 동의하고 사이트 열기**를 누르면 공고 목록이 열립니다.
2. 원하는 공고에 로그인하고 지원서 화면에서 확장 아이콘을 누르세요. Intro로 돌아와 공고명과 주소를 확인하세요. 이미 연결된 지원서는 카드에서 선택한 뒤 **작성**을 누르면 됩니다.
3. **동의하고 자동 작성**을 누르면 확장이 해당 지원서의 빈칸을 채우고 결과 탭을 보여줍니다. **취소**하면 지원서의 문항을 읽거나 입력하지 않습니다. 기존 답변 수정은 `/apply-assist`에서, 최종 제출은 채용 사이트에서 직접 진행하세요.

세 예시(경력형·자소서형·일본 ES)와 확장은 같은 `public/bridge/form.js`를 사용합니다. 어댑터나 확장 소스가 바뀌면 저장소 루트에서 다운로드 파일을 갱신합니다.

```sh
zip -j apps/web/public/bridge/intro-form-bridge.zip apps/browser-extension/manifest.json apps/browser-extension/worker.js apps/web/public/bridge/form.js apps/web/public/bridge/job-sites.json
```

### 일본 채용 사이트와 일본어 변환

`/job-sites`는 한국(원티드·사람인·잡코리아·인크루트)과 일본(마이나비·KOREC·리쿠나비·마이나비 전직·doda) 사이트를 나눠 보여 줍니다. 목록은 `public/bridge/job-sites.json` 하나를 웹과 확장이 함께 씁니다(`country`, `language`).

- **작성 언어**: 일본 사이트의 지원서에 작성하면 확인 창에서 “일본어로 작성”(기본) 또는 “한국어 원본으로 작성”을 고릅니다. 목록에 없는 사이트는 주소가 `.jp`이면 일본어로 봅니다. `/apply-assist`는 읽은 양식의 언어로 자동 선택합니다.
- **요청 시 변환**: 일본어를 골랐는데 일본어판이 비어 있거나 원문이 바뀐 항목이 있으면, 동의한 뒤 AI로 먼저 옮기고 작성합니다(`POST /api/v1/ai/translate`, 로그인 필요). 변환하지 못하면 아무것도 입력하지 않고 이유(로그인·서버 연결)를 보여 줍니다.
- **일본어판 편집**: `/dashboard?view=ja`에서 한국어 원문 옆에 일본어판을 고칠 수 있습니다. 항목마다 번역 당시 원문의 지문을 저장해, 원본을 바꾸면 “원문이 바뀌었어요”로 표시하고 그 항목만 다시 변환합니다. 브라우저 저장소 `intro.resume.ja.v1`에만 둡니다.
- **이름**: 氏名·フリガナ는 서버로 보내지 않고 한글 이름에서 가타카나 읽기를 제안합니다(예: 김지원 → キム ジウォン). 姓/名, セイ/メイ로 나뉜 칸과 ふりがな(히라가나) 칸도 채웁니다.
- **칸 인식**: `form.js`가 일본어 항목명(氏名·フリガナ·自己PR·志望動機·学生時代に力を入れたこと 등), 표(`th`)·정의 목록(`dt`)으로 된 항목명, 「400字以内」 같은 글자 수 제한을 읽습니다. 일본어 문장은 띄어 쓰지 않고, 제한을 넘는 문장에서 멈춥니다.
- 개발 환경의 `INTRO_LLM_PROVIDER=fake`는 원문 앞에 `［テスト訳］`만 붙여 돌려줍니다. 실제 번역은 `apps/api/.env`에 `INTRO_LLM_PROVIDER=openai_compatible`과 `INTRO_LLM_BASE_URL`·`INTRO_LLM_MODEL`·`INTRO_LLM_API_KEY`를 설정하세요.

### 고객센터
- 두 경로로 문의를 보냅니다. 로그인하면 `POST /api/v1/support/inquiries`로 서버에 접수하고 ‘내 문의’에서 답변을 봅니다. 로그인하지 않았거나 서버에 닿지 않으면 `mailto:` 링크와 주소·내용 복사 버튼을 씁니다.
- 새 문의 알림 메일은 `INTRO_SUPPORT_EMAIL`(API 환경변수)을 설정했을 때만 보냅니다. 메일에는 문의 번호와 분류만 들어갑니다.
- 운영자는 `/admin/support/inquiry/`(Django 관리자, 로컬 `http://localhost:8000/admin/support/inquiry/`)에서 문의를 읽고 답변합니다. 운영 환경에서는 기존 원칙대로 VPN·IP 제한 뒤에 둡니다. 자세한 규칙은 [ADR-0008](../../docs/adr/0008-support-inquiries-operator-access.md)을 보세요.

### 채용 사이트 화면 테스트

`apps/web`에서 `npm ci`, `npm run test:e2e:install`, `npm run test:e2e` 순서로 실행합니다. 가상 이력서와 확장 연결 응답으로 사이트 열기, 동의 취소, 선택한 공고에만 작성되는지를 검사합니다. `resume-account.spec.mjs`는 세션과 `/api/v1/vault/resume/*`를 흉내 내 로그아웃 저장, 로그인 중 PUT(버전·소유자 헤더), 로컬 사본 올리기, 409 충돌, GET 실패 후 재시도를 검사합니다. 예시 지원서에서는 입력칸의 값과 발생한 이벤트도 확인합니다. `japan.spec.mjs`는 번역 API를 브라우저 안에서 흉내 내 작성 언어 선택, 변환 후 작성, 로그인하지 않았을 때 멈추는지, 일본어판의 원문 변경 표시, 일본 ES 예시 양식을 검사합니다.

### 랜딩 영상 다시 만들기

실제 앱을 녹화해 `public/media`의 MP4·WebP를 다시 만듭니다. 가상 데이터만 씁니다. 필요한 것은 ffmpeg와 설치된 Chrome입니다.

```bash
npm run build && npx next start -p 3210 -H 127.0.0.1   # 별도 셸. dev 서버는 쓰지 않습니다
LANDING_BASE_URL=http://127.0.0.1:3210 CHROME_PATH=/usr/bin/google-chrome npm run media:landing
npm run media:landing -- japan-es                       # 클립 하나만
LANDING_DEVICE=phone npm run media:landing              # 폰 화면(PWA) 영상: <클립>-phone.mp4·webp (390×844 화면의 위쪽 1:2)
```
