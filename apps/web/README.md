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
- 이력서는 로그인해도 아직 서버로 보내지 않고 이 브라우저에만 저장합니다.

### 지원서 연결 확장

`/dashboard`에 자기소개서를 저장한 뒤, PC Chrome에 연결 확장 0.6.0을 설치하고 `/job-sites` 탭에서 확장 아이콘을 누르세요. 이전 버전을 사용 중이면 새 ZIP을 풀어 확장을 갱신하세요.

1. 사이트 카드에서 **작성 → 동의하고 사이트 열기**를 누르면 공고 목록이 열립니다.
2. 원하는 공고에 로그인하고 지원서 화면에서 확장 아이콘을 누르세요. Intro로 돌아와 공고명과 주소를 확인하세요. 이미 연결된 지원서는 카드에서 선택한 뒤 **작성**을 누르면 됩니다.
3. **동의하고 자동 작성**을 누르면 확장이 해당 지원서의 빈칸을 채우고 결과 탭을 보여줍니다. **취소**하면 지원서의 문항을 읽거나 입력하지 않습니다. 기존 답변 수정은 `/apply-assist`에서, 최종 제출은 채용 사이트에서 직접 진행하세요.

두 예시와 확장은 같은 `public/bridge/form.js`를 사용합니다. 어댑터나 확장 소스가 바뀌면 저장소 루트에서 다운로드 파일을 갱신합니다.

```sh
zip -j apps/web/public/bridge/intro-form-bridge.zip apps/browser-extension/manifest.json apps/browser-extension/worker.js apps/web/public/bridge/form.js apps/web/public/bridge/job-sites.json
```

### 채용 사이트 화면 테스트

`apps/web`에서 `npm ci`, `npm run test:e2e:install`, `npm run test:e2e` 순서로 실행합니다. 가상 이력서와 확장 연결 응답으로 사이트 열기, 동의 취소, 선택한 공고에만 작성되는지를 검사합니다. 예시 지원서에서는 입력칸의 값과 발생한 이벤트도 확인합니다.
