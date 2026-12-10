# F. 랜딩 개편: 기능 설명형 · 인터랙티브 · 동적 영상 (설계 문서)

- 브랜치: `feature/landing-showcase`. `feature/help-center`(E)에서 만든다: `git checkout feature/help-center && git checkout -b feature/landing-showcase`.
- 커밋 메시지는 영어로 쓰고, 공통 규칙에 있는 attribution 줄을 붙인다. 이 문서는 `docs/design/landing-showcase.md`로 함께 커밋한다.
- 이 문서에서 "한다/정한다"로 끝나는 문장은 모두 결정 사항이다. 구현자가 고를 것은 없다. 따옴표 안의 문구는 글자 그대로 쓴다.

---

## 1. 현재 상태 (main aa8dd67, 코드로 직접 확인)

**랜딩** `apps/web/src/app/page.tsx`(서버 컴포넌트)
- 구성 순서: `skip-link` → `LandingHeader`(`components/landing/header.tsx`) → `<main id="main">`.
- `main` 안:
  - 히어로 `.hero-wrap > section.landing-hero`: 카피, 버튼 "내 이력서 작성하기"(`/dashboard`)와 "사용 방법 보기"(`/guide`), `WritingPreview`.
  - `nav.tool-shelf`: 링크 3개(`/vault`, `/postings/new`, `/applications/hanbit-frontend`).
  - `section.rule-section#rules`: `Ruler` 아이콘, h2 "같은 글인데, 왜 글자수가 다를까요?", `RuleDemo`.
- `main` 다음에 `footer.landing-footer`.
- 스타일은 `src/app/landing.css`에 있다.
  - `.landing`에서 쓰는 별칭: `--paper`, `--navy`, `--blue`, `--muted`, `--line`.
  - `.wrap`(76rem), 초점 표시(`3px #7772eb`), `.section-copy`, `.rule-lab`.
  - 반응형 기준: 56rem, 45rem, 34rem, 29rem.
  - reduced-motion이면 전환 효과를 없앤다.
- 토큰은 `globals.css @theme`에 있다. 원고지 초록(grid)은 글자수 미터에만, 형광펜(mark #cde2ff)은 공고 키워드에만 쓴다.

**히어로 영상** `components/landing/writing-preview.tsx`
- `prefers-reduced-motion`을 `useSyncExternalStore`로 읽는다. 서버 스냅숏은 true다.
- 여기에 `useDisplayPreference("reduceMotion")`를 더해 자동 재생 여부를 정한다.
- 마크업: `figure#how.workflow-video` 안에 `<video controls preload="metadata">`가 있다.
- 파일:
  - `public/media/resume-workflow.mp4`: H.264 High, 960×640, 15fps, 15초, 82KB.
  - 포스터 `.webp`: 30KB.
- 포스터를 보면 앱 화면이 아니라 "원본·경력형·문항형" 탭이 있는 시연 장면이다. 이번에 다시 만들지 않는다.

**보여 줄 실제 화면에서 확인한 것**
- 로그인 상태(세션 응답 `meta.is_authenticated:false`):
  - 이력서와 보관함은 localStorage에 바로 저장된다(`doc-sync.ts` `change`).
  - 저장 상태 표시는 "브라우저에 자동 저장"이다.
  - 세션 서버에 닿지 않으면 "unavailable"이 되어 "로그인 서버 연결 전"이 보인다. 그래서 녹화할 때는 세션을 "로그인 안 함"으로 흉내 낸다.
- `/apply-assist`의 예시 양식(경력형·자소서형·일본 ES):
  - 확장 없이 `public/bridge/sample-*.html` iframe에 실제 `form.js`로 채워진다.
  - 동의 창은 `AutofillConsent`이다. 제목 "지원서 자동 작성에 동의할까요?", 버튼 "동의하고 자동 작성".
- 일본 ES:
  - 일본어판(`intro.resume.ja.v1`)이 모두 최신이면 `.japanese-strip`에 "일본어 16개"가 나오고 변환 버튼은 없다(노드로 계산해 확인).
  - 칸 이름 姓·名·セイ·メイ·自己PR은 `tests/browser/japan.spec.mjs`가 이미 쓴다.
- `/overview` 목데이터는 `checkPosting`으로 확인했다.
  - 한빛테크: 문항 2 빈 답, 문항 3 "3자 초과".
  - 누리소프트: 문항 1 분량 부족, 문항 2 빈 답.
- 작성실의 "경험으로 초안 쓰기"는 화면 안의 가짜 스트리밍이다. AI가 로그인 없이 되는 것처럼 보이므로 영상에 쓰지 않는다.
- AI 피드백·추천·번역은 로그인과 API가 필요하다. 공개 Vercel 배포에는 API가 없다.

**녹화 환경(확인함)**
- ffmpeg 6.1.1(libx264, libwebp).
- `/usr/bin/google-chrome`: Chrome for Testing 158.
- `@playwright/test` 1.62.1:
  - `chromium`을 내보낸다.
  - 헤드리스로 띄울 때 `--hide-scrollbars`를 붙이므로 스크롤바 폭이 없다.
  - 스크린샷 `clip`은 뷰포트 좌표다.
  - 스크린샷 직전에 `document.fonts.ready`를 기다린다.
- 글꼴:
  - Noto Sans CJK KR/JP가 설치돼 있다.
  - IBM Plex Sans KR은 굵기마다 unicode-range 조각 94개로 나뉘어, 글자가 처음 나올 때 받아 온다.
- Node 22.23: `.ts`를 타입 제거로 바로 실행한다. `npm test`가 이미 이 방식이다.

**테스트**
- `tests/browser/landing.spec.mjs`: 머리 계정 버튼 3개만 검사한다.
- 설정 `node_modules/.cache/playwright.chrome.config.mjs`: dev 서버 3105, Chrome 경로.

**E와의 경계**
- E가 먼저 들어가 푸터의 "자주 묻는 질문" 링크와 문의 영역을 고객센터로 바꾼다.
- 이 브랜치는 E 위에서 시작한다. 따라서 `page.tsx`의 `<footer>` 블록, 그 블록이 쓰는 import·상수, `landing.css`의 푸터 규칙은 글자 하나도 바꾸지 않는다.
- `docs/02-ui-design.md`에서 E가 고친 줄(푸터 행, `/guide`·고객센터 행)도 그대로 둔다.

## 2. 목표와 범위

**목표**
1. 히어로 다음 순서를 이렇게 바꾼다:
   - 기능 바로가기
   - 기능 섹션 6개(이력서, 자동 작성, 일본 지원, 경험 보관함, 지원 현황, 글자수 규칙)
   - 보안 띠
   - 마무리 CTA
2. 섹션 네 곳에 실제 앱을 녹화한 반복 영상을 둔다.
   - 6–9초, MP4(H.264, 소리 없음)와 WebP 포스터.
   - 다시 만들 수 있게 녹화 스크립트를 커밋한다.
3. API 없이 도는 체험 세 개를 둔다.
   - `MatchDemo`: 보관함 비교, 실제 `matchPosting` 사용.
   - `KanaDemo`: 이름 읽기, 실제 `suggestKana` 사용.
   - 기존 `RuleDemo`.
4. `WritingPreview`를 재사용 컴포넌트 `FeatureVideo`로 바꾼다.
   - 포스터는 화면 가까이 왔을 때 붙인다.
   - 절반 이상 보일 때만 재생하고, 벗어나면 멈춘다.
   - 앱 설정의 동작 줄이기만 따른다. 시스템의 동작 줄이기와는 상관없이 자동 재생한다(2026-12-08 결정, 소리 없음·일시정지 버튼 있음).
   - 재생/일시정지 버튼과 영상 설명을 둔다.
5. 문구는 사실만 말한다.
   - AI는 로그인한 뒤에만 쓸 수 있다.
   - 자동 작성은 PC Chrome 확장이 필요하다.
   - 제출은 사용자가 직접 한다.
   - 첨부 파일은 이 브라우저에만 있다.

**비목표**
- 앱 화면 자체, 머리·히어로 카피, 푸터, 히어로 영상은 바꾸지 않는다.
- AI 결과 화면은 녹화하지 않고, AI 응답을 흉내 내지도 않는다. 지어낸 AI 결과를 보여 주게 되기 때문이다.
- GIF는 쓰지 않는다. 같은 장면이 MP4보다 몇 배 크고 멈출 수 없다.
- 스크롤에 따라 나타나는 연출, 패럴랙스, 애니메이션 라이브러리는 넣지 않는다(설치된 것도 없다).
- 랜딩 본문 영어판, 휴대폰 세로 전용 영상, Lighthouse CI는 만들지 않는다.

## 3. 페이지 구성과 화면 설계

### 3.1 디자인 방향

기존 말(종이와 책상, 블루블랙 잉크, 원고지)을 그대로 쓴다. 새로 더하는 장치는 하나다.

- **실제 화면 영상은 색인 탭이 달린 종이 시트에 담는다.**
  - 탭에는 앱 메뉴와 같은 아이콘과 화면 이름을 적는다(예: "내 이력서").
  - 탭이 있으면 녹화, 탭이 없으면 직접 만져 보는 체험이라는 뜻이 된다. 그래서 체험에는 탭을 달지 않는다.
- 강한 대비는 보안 띠(네이비) 한 곳에만 둔다.

| 이름 | 값 | 쓰임 |
|---|---|---|
| 종이 | #ffffff (`--color-sheet`, `--paper`) | 기본 바탕, 시트, 탭 |
| 책상 | #f4f6fa (`--color-desk`) | 이력서·일본 지원·지원 현황 섹션 띠 |
| 잉크 | #17243a (`--color-ink`, `--navy`) | 글자, 보안 띠 바탕 |
| 보조 잉크 | #536075 (`--color-ink-soft`, `--muted`) | 설명 글 |
| 블루블랙 | #344dbe (`--color-accent`, `--blue`) | 아이콘, 링크, 주 버튼 |
| 가는 선 | #dce2eb (`--color-rule`, `--line`) | 시트·탭·격자 |

- **글꼴**
  - 제목과 인터페이스는 IBM Plex Sans KR.
  - Hahmlet(세리프)는 사용자가 쓴 글에만 쓴다: `RuleDemo` 예문, `MatchDemo` 항목 제목, `KanaDemo` 입력칸.
  - h2는 기존 `.section-copy h2`(clamp 1.85–3rem, 600, 자간 -.065em)를 그대로 쓴다.
- **움직임**
  - 화면에 보이는 영상만 움직인다.
  - 섹션 등장 효과는 없다.
  - 조작에 반응하는 색 전환(.16–.2s)만 둔다. reduced-motion 규칙은 이미 있다.
- **배치**
  - 모두 왼쪽 정렬한다.
  - 데스크톱은 글:미디어를 0.8fr:1.2fr 두 단으로 놓고, 미디어 위치를 섹션마다 좌우로 번갈아 둔다.
  - 56rem 이하는 한 단으로 쌓는다(글 → 미디어).
  - 미디어 단 너비는 1440px 화면에서 약 686px이다. 녹화 영역 720 CSS px이 거의 1:1로 보인다.

### 3.2 정보 구조

| 순서 | id | 띠 | 미디어(데스크톱 위치) | 섹션 링크 |
|---|---|---|---|---|
| 머리, 히어로 | — | 흰 | 히어로 `FeatureVideo`(그대로 오른쪽) | 그대로 |
| 기능 바로가기 | — | 흰 | 6칸 링크(옛 tool-shelf 자리) | `#resume`…`#rules` |
| 이력서 | `resume` | 책상 | 영상 `resume-write` 오른쪽 | `/dashboard` |
| 자동 작성 | `autofill` | 흰 | 영상 `form-autofill` 왼쪽 | `/apply-assist`, `/job-sites` |
| 일본 지원 | `japan` | 책상 | 영상 `japan-es` 오른쪽, 글 단에 `KanaDemo` | `/dashboard?view=ja` |
| 경험 보관함 | `vault` | 흰 | `MatchDemo` 왼쪽 | `/vault` |
| 지원 현황 | `overview` | 책상 | 영상 `overview-check` 오른쪽 | `/overview` |
| 글자수 규칙 | `rules` | 흰 | `RuleDemo` 왼쪽 | `/postings/new` |
| 보안 | `privacy` | 네이비 | 4단 목록 | `/settings/privacy` |
| 시작하기 | `start` | 흰 | 버튼 2개 | `/dashboard`, `/guide` |
| 푸터 | — | — | E 그대로 | E 그대로 |

**tool-shelf는 합친다.**
- 모양(1px 격자, 아이콘 타일, 제목, 한 줄 설명)은 유지한다.
- 링크 대상만 이 페이지의 섹션으로 바꿔 "기능 바로가기"로 만든다.
- 앱 화면으로 가는 링크는 각 섹션 끝과 머리 메뉴에 있다.

### 3.3 와이어프레임

```
데스크톱 ≥1024
[머리 그대로]
[히어로 그대로: 카피 | 영상(재생 버튼)]
┌ 기능 바로가기 3×2, 1px 격자 ──────────────────────────┐
│▣ 이력서        │▣ 지원서 자동 작성 │▣ 일본 지원        │
│▣ 경험 보관함   │▣ 지원 현황        │▣ 글자수 규칙      │
└───────────────────────────────────────────────────┘
 아래 영상은 실제 Intro 화면…(작은 글)
[책상] 아이콘/h2/p/요점/링크        │ ┌탭: 내 이력서┐
                                   │ ┌──────시트(3:2 영상)──┐
                                   │ │                (⏸) │ 캡션
[흰 ] ┌탭: 채용 양식에 작성┐ 시트    │ 아이콘/h2/p/요점/사이트 목록/링크
[책상] h2/p/요점/[이름 읽기 체험]/링크 │ 탭+시트
[흰 ] [MatchDemo: 공고·항목 | 결과]  │ h2/p/요점/링크
[책상] h2/p/요점/링크               │ 탭+시트(지원 현황)
[흰 ] [RuleDemo]                   │ h2/p/요점/링크
[네이비] h2 / 4단(아이콘·h3·p) / 링크
[흰 ] h2 + p                        [내 이력서 작성하기][사용 방법 보기]
[푸터 E]

휴대폰 390: 모두 한 단. 바로가기는 2열(설명 글 숨김). 체험은 세로로 쌓기. 보안은 1단.
```

### 3.4 섹션별 문구 (그대로 쓴다)

**기능 바로가기**
- 마크업: `nav aria-label="기능 바로가기"`. 각 항목은 제목, 설명, 아이콘 순으로 적는다.
  - "이력서" / "한 번 써 두는 원본" / `NotebookPen` → `#resume`
  - "지원서 자동 작성" / "빈칸을 이력서로 채우기" / `PanelsTopLeft` → `#autofill`
  - "일본 지원" / "일본어판과 이름 읽기" / `Languages` → `#japan`
  - "경험 보관함" / "공고에 맞는 경험 고르기" / `Layers` → `#vault`
  - "지원 현황" / "마감 전 덜 쓴 곳 찾기" / `House` → `#overview`
  - "글자수 규칙" / "사이트마다 다른 계산 비교" / `Ruler` → `#rules`
- 바로 아래 `p.media-note`: "아래 영상은 실제 Intro 화면을 녹화했어요. 화면 속 사람과 회사는 모두 가상이에요."

**#resume** (아이콘 `NotebookPen`)
- h2: "지원서마다 다시 쓰던 칸을<br />한 곳에 모아요"
- p: "이름·연락처·주소 같은 인적 사항, 학력, 경력과 프로젝트, 자기소개서와 지원 동기를 한 화면에 정리해요. 경력마다 담당 업무와 주요 성과를 나눠 적어 두면, 지원서 칸에 맞게 나눠 넣거나 한 문항으로 합쳐 써요."
- 요점:
  - "자동 저장": "로그인하지 않으면 이 브라우저에, 로그인하면 계정에 암호화해 저장해요."
  - "첨부 파일": "경험마다 붙인 파일은 서버로 보내지 않고 이 브라우저에만 둬요."
- 링크: "내 이력서 열기" → `/dashboard`

**#autofill** (아이콘 `PanelsTopLeft`)
- h2: "지원서의 빈칸은<br />이력서로 채워요"
- p: "PC Chrome에 연결 확장을 설치하고, 로그인한 지원서 탭을 Intro와 연결하세요. 이름·학교·회사·담당 업무처럼 이름표가 있는 빈칸을 이력서 내용으로 채워요. 확장을 설치하기 전에는 예시 양식으로 먼저 해 볼 수 있어요."
- 요점:
  - "빈칸만": "이미 쓴 답은 건드리지 않아요. 바꿀 답은 문항별 검토에서 직접 골라요."
  - "제출은 직접": "채용 사이트 비밀번호는 받지 않아요. 결과를 확인하고 제출 버튼은 직접 눌러요."
- `SiteList`:
  - 제목: "채용 사이트 화면에서 바로 열 수 있어요"
  - 목록: `lib/job-sites`의 `countries`·`sites`로 그린다. 한국은 원티드·사람인·잡코리아·인크루트, 일본은 마이나비·KOREC·리쿠나비·마이나비 전직·doda.
  - 안내: "사이트 전용 편집기와 파일 첨부는 직접 입력해요."
- 링크: "예시 양식으로 해 보기" → `/apply-assist`, "채용 사이트 보기" → `/job-sites`

**#japan** (아이콘 `Languages`)
- h2: "일본 공고에는<br />일본어판으로"
- p: "한국어 이력서 옆에 일본어판을 따로 두고, 일본 채용 사이트에는 일본어판으로 작성해요. 일본어판은 직접 고치거나 로그인한 뒤 AI로 옮길 수 있어요. 한국어 원문을 고치면 다시 옮겨야 할 항목을 알려 줘요."
- 요점(일본어 글자는 `<span lang="ja">`로 감싼다):
  - "일본식 입력칸": "氏名·フリガナ는 성과 이름 칸에 나눠 넣고, 自己PR·志望動機 칸을 찾아 채워요."
  - "글자 수 제한": "「400字以内」 같은 제한을 읽고, 넘치는 문장 앞에서 멈춰요."
- 요점 아래에 `<KanaDemo />`.
- 링크: "일본어판 열기" → `/dashboard?view=ja`

**#vault** (아이콘 `Layers`)
- h2: "공고마다 맞는 경험을<br />골라 비교해요"
- p: "기술 스택, 성격·강점, 동아리·수상 같은 활동을 경험 보관함에 모아 두세요. 공고를 고르고 항목을 선택하면 필수·우대 기술과 인재상 가운데 무엇을 채웠고 무엇이 비었는지 바로 보여 줘요."
- 요점:
  - "공고별 이력서": "기본 이력서는 그대로 두고, 공고마다 넣을 항목과 순서, 문구를 따로 저장해요."
  - `<AiMark /> AI 추천`: "로그인하면 고른 항목을 어느 문항에 어떻게 쓸지 추천받아요. 추천은 참고용이에요."
- 링크: "경험 보관함 열기" → `/vault`

**#overview** (아이콘 `House`)
- h2: "마감 전에<br />덜 쓴 곳을 찾아요"
- p: "지원 현황은 마감이 가까운 순서로 지원서를 보여 줘요. 공고마다 비어 있는 답, 넘친 분량, 사이트가 받지 않는 글자, 지우지 않은 ○○ 같은 표시를 AI 없이 찾아요."
- 요점:
  - `<AiMark /> AI 피드백`: "로그인하면 답변 하나씩 잘한 점과 고칠 점을 받아 볼 수 있어요. 피드백은 저장하지 않아요."
  - "작성실": "덜 쓴 문항은 원고지 칸으로 분량을 보며 바로 고쳐 써요."
- 링크: "지원 현황 열기" → `/overview`

**#rules** (아이콘 `Ruler`)
- h2와 p는 지금 그대로 쓴다.
- 요점 하나를 더한다. "공고마다 다른 규칙": "작성실과 지원 현황은 공고에 맞는 규칙으로 글자수를 세요."
- 링크: "사이트 규칙 맞춰 보기" → `/postings/new`

**#privacy**
- h2: "내 이력은 나만 열 수 있게"
- 각 항목은 아이콘 22, `h3`, `p`로 만든다.
  1. `LockKeyhole`: "회원마다 다른 키로 암호화" / "로그인하면 이력서와 보관함을 계정에 암호화해 저장하고, 운영자 화면에도 내용이 나오지 않아요."
  2. `KeyRound`: "채용 사이트 비밀번호는 받지 않아요" / "자동 작성은 내가 로그인한 Chrome 탭에서만 하고, 제출은 직접 해요."
  3. `EyeOff`: "AI에는 가린 채로" / "AI 기능을 쓸 때 이름·이메일·전화번호는 가린 채 보내고, 보낸 글은 서버 기록에 남기지 않아요."
  4. `Paperclip`: "첨부 파일은 이 브라우저에만" / "경험에 붙인 파일은 로그인해도 서버로 보내지 않아요."
- 링크 `a.privacy-link`: "개인정보처리방침 보기" → `/settings/privacy`

**#start**
- h2: "이력서 한 장으로 시작해요"
- p: "회원가입 없이 바로 써 볼 수 있어요. 로그인하면 다른 기기에서도 이어 쓰고, AI 피드백·추천·일본어 변환을 쓸 수 있어요."
- 버튼은 히어로 클래스를 재사용한다.
  - `primary-action`, `Pencil` 아이콘: "내 이력서 작성하기" → `/dashboard`
  - `secondary-action`: "사용 방법 보기" → `/guide`

**영상 문구** (`FeatureVideo` 속성)

| 클립 | name(버튼·aria-label) | tab | caption |
|---|---|---|---|
| 히어로 | "작성 과정 영상" | 없음 | "같은 경험이 경력형의 두 입력칸과 자소서형의 한 문항에 들어가는 과정"(그대로) |
| resume-write | "이력서 작성 영상" | `NotebookPen` + "내 이력서" | "경력의 담당 업무와 주요 성과를 나눠 적으면 입력하는 대로 저장돼요." |
| form-autofill | "자동 작성 영상" | `PanelsTopLeft` + "채용 양식에 작성" | "동의하면 경력형 예시 지원서의 빈칸이 이력서 내용으로 채워져요." |
| japan-es | "일본 ES 자동 작성 영상" | `PanelsTopLeft` + "채용 양식에 작성" | "일본 ES 예시에는 일본어판 내용이 들어가요." |
| overview-check | "지원 현황 점검 영상" | `House` + "지원 현황" | "한빛테크 지원서에서 비어 있는 문항과 넘친 문항을 찾았어요." |

**description**: 시각적으로 숨기고 `aria-describedby`로 연결한다. 일본어 글자는 넣지 않는다.
- 히어로: "영상 내용: 원본에 적어 둔 인턴 경험이 경력형 양식에서는 담당 업무와 주요 성과 두 칸에 나뉘어 들어가고, 문항형 양식에서는 한 문항의 답으로 합쳐지는 과정을 보여 줍니다."
- resume-write: "영상 내용: 처음 화면에 이력서 작성 항목 목록과 ‘브라우저에 자동 저장’ 표시가 보입니다. ‘경력’을 눌러 가온물류 프론트엔드 인턴 경력으로 이동한 뒤, 담당 업무에 ‘배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.’, 주요 성과에 ‘첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.’를 입력합니다."
- form-autofill: "영상 내용: 채용 양식에 작성 화면에서 대상 양식으로 ‘경력형 예시’를 고르면 빈 지원서가 열립니다. ‘빈칸 자동 작성’을 누르면 빈칸만 채우고 최종 제출은 직접 한다는 확인 창이 나오고, ‘동의하고 자동 작성’을 누르면 성명, 휴대폰 번호, 생년월일, 주소, 회사명, 담당 업무, 주요 성과 칸이 채워집니다."
- japan-es: "영상 내용: 일본 ES 예시를 연 화면에서 일본어판 16개 항목으로 작성한다는 안내를 확인하고 ‘빈칸 자동 작성’과 ‘동의하고 자동 작성’을 누릅니다. 이름과 이름 읽기 칸이 성과 이름으로 나뉘어 채워지고, 학교 이름과 자기 PR, 지원 동기 칸에 일본어판 내용이 들어갑니다."
- overview-check: "영상 내용: 지원 현황 화면에 마감이 가까운 순서로 지원서가 있습니다. 한빛테크 지원서의 ‘문항 점검 · AI 피드백’을 펼치면 덜 쓴 부분으로 ‘문항 2 가장 어려웠던 기술 문제: 아직 비어 있어요’와 ‘문항 3 협업 중 의견 충돌 해결: 3자 초과’가 나오고, 아래에 문항마다 ‘AI 피드백 받기’ 버튼이 있습니다."

### 3.5 마크업 규칙 (`page.tsx`)

`page.tsx`는 서버 컴포넌트로 둔다. 바꾸는 범위는 이렇다.
- `<main>` 안: 히어로의 `WritingPreview`만 `FeatureVideo`로 바꾸고, `tool-shelf`와 `rule-section`은 지운다.
- import 정리: 지운 부분 때문에 안 쓰게 된 import(`FileText`, `FolderOpen`, `tools`, `WORKSPACE`)를 지운다. 단, 푸터가 쓰는 import는 남긴다.

섹션 하나는 이 모양으로 만든다. 섹션마다 컴포넌트를 따로 만들지 말고 JSX를 그대로 적는다.

```tsx
<div className="feature-band" data-tone="desk">{/* 흰 띠는 data-tone 없이 */}
  <section className="feature wrap" id="resume" aria-labelledby="resume-title">{/* 왼쪽 미디어면 data-media="left" */}
    <div className="section-copy feature-copy">
      <NotebookPen size={28} strokeWidth={1.6} aria-hidden="true" />
      <h2 id="resume-title">지원서마다 다시 쓰던 칸을<br />한 곳에 모아요</h2>
      <p>…</p>
      <ul className="feature-points"><li><strong>자동 저장</strong><span>…</span></li></ul>
      <div className="feature-links"><Link href="/dashboard">내 이력서 열기</Link></div>
    </div>
    <FeatureVideo src="/media/resume-write.mp4" poster="/media/resume-write.webp" width={1200} height={800}
      name="…" caption="…" description="…" tab={<><NotebookPen size={15} aria-hidden="true" />내 이력서</>} />
  </section>
</div>
```

- DOM 순서는 언제나 글이 먼저, 미디어가 나중이다. 왼쪽 배치는 CSS `grid-template-areas`로만 바꾼다. 그래야 h2가 h3(MatchSummary)보다 앞에 온다.
- 히어로는 `<FeatureVideo id="how" className="workflow-video" priority src="/media/resume-workflow.mp4" poster="/media/resume-workflow.webp" width={960} height={640} … />`로 둔다.
- 보안 섹션은 `<div className="privacy-band"><section className="privacy wrap" id="privacy" aria-labelledby="privacy-title">`로 감싼다. 시작하기는 `<section className="closing wrap" id="start" aria-labelledby="start-title">`이다.
- `FeatureIndex`와 `SiteList`는 서버 컴포넌트다(5.2).

### 3.6 CSS

**`landing.css` 수정**
1. 13행 초점 규칙의 `:is(...)`에 `input`을 더한다.
2. 50–52행 `.workflow-video` 규칙 셋을 다음 한 줄로 바꾼다.
   `.workflow-video .feature-video-frame { border-color: #d5deef; border-radius: 1.1rem; background: #e6edfc; }`
3. `.tool-shelf` 규칙을 모두 지운다. 56–59·61–62행과 미디어 쿼리 안의 92·102–105행이다. `.tool-icon`(60행)은 남긴다.
4. `.rule-section` 규칙을 지운다(63–64·93·106행). 96행은 `.landing-hero { grid-template-columns: minmax(0,1fr); }`만 남긴다.

**새 파일 `src/app/landing-features.css`**: `page.tsx`에서 `./landing.css` 다음에 import한다.

```css
.landing .feature-index ul { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 1px; background: var(--line); border-block: 1px solid var(--line); }
.feature-index a { display: flex; align-items: center; gap: .9rem; height: 100%; min-height: 4.75rem; padding: 1.05rem clamp(.75rem,2vw,1.75rem); background: var(--paper); transition: background-color .2s; }
.feature-index a:is(:hover, :focus-visible) { background: var(--color-accent-wash); }
.feature-index strong, .feature-index small { display: block; }
.feature-index small { margin-top: .1rem; color: var(--muted); font-size: .87rem; }
.media-note { padding-top: .85rem; color: var(--muted); font-size: .86rem; }

.feature-band[data-tone="desk"] { background: var(--color-desk); }
.feature { display: grid; grid-template-columns: minmax(0,.8fr) minmax(0,1.2fr); grid-template-areas: "copy media"; gap: clamp(2rem,5vw,4.5rem); align-items: center; padding-block: clamp(3.5rem,7vw,6.5rem); }
.feature[data-media="left"] { grid-template-columns: minmax(0,1.2fr) minmax(0,.8fr); grid-template-areas: "media copy"; }
.feature > .feature-copy { grid-area: copy; min-width: 0; }
.feature > :not(.feature-copy) { grid-area: media; min-width: 0; }
.feature-copy > p { max-width: 27rem; }
.feature-points { display: grid; gap: .75rem; max-width: 27rem; margin-top: 1.4rem; }
.feature-points li { display: grid; gap: .1rem; padding-left: .9rem; border-left: 2px solid var(--color-rule-strong); }
.feature-points strong { display: flex; align-items: center; gap: .45rem; font-size: .95rem; font-weight: 600; }
.feature-points span { color: var(--muted); font-size: .92rem; line-height: 1.65; }
.feature-links { display: flex; flex-wrap: wrap; gap: .25rem 1.1rem; margin-top: 1.25rem; }
.feature-links a { display: inline-flex; align-items: center; min-height: 2.75rem; color: var(--blue); font-weight: 600; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .28em; }
.feature-links a:hover { text-decoration-thickness: 2px; }

.feature-video { margin: 0; min-width: 0; }
.feature-video-tab { position: relative; z-index: 1; display: flex; width: fit-content; align-items: center; gap: .4rem; margin: 0 0 -1px 1.1rem; padding: .4rem .85rem .35rem; border: 1px solid var(--color-rule); border-bottom: 0; border-radius: .6rem .6rem 0 0; background: var(--color-sheet); color: var(--muted); font-size: .82rem; font-weight: 600; }
.feature-video-tab svg { color: var(--blue); }
.feature-video-frame { position: relative; overflow: hidden; border: 1px solid var(--color-rule); border-radius: var(--radius-sheet); background: var(--color-desk); }
.feature-video video { display: block; width: 100%; height: auto; aspect-ratio: 3 / 2; }
.feature-video-toggle { position: absolute; right: .75rem; bottom: .75rem; display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 999px; background: rgb(23 36 58 / .72); color: #fff; transition: background-color .16s; }
.feature-video-toggle:hover { background: rgb(23 36 58 / .9); }
.feature-video figcaption { padding: .65rem .2rem 0; color: var(--muted); font-size: .88rem; }

.site-list { max-width: 27rem; margin-top: 1.4rem; }
.site-list-title { font-size: .9rem; font-weight: 600; }
.site-list dl { display: grid; gap: .5rem; margin-top: .55rem; }
.site-list dl > div { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
.site-list dt { width: 2.5rem; color: var(--muted); font-size: .84rem; font-weight: 600; }
.site-list dd { padding: .2rem .55rem; border: 1px solid var(--color-rule); border-radius: var(--radius-chip); background: var(--color-sheet); font-size: .84rem; }
.site-list-note { margin-top: .55rem; color: var(--muted); font-size: .84rem; }

.match-lab { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 1.1rem 1.4rem; padding: 1.15rem; border: 1px solid var(--color-rule); border-radius: 1rem; background: var(--color-sheet); }
.match-lab fieldset { min-width: 0; margin: 0; padding: 0; border: 0; grid-column: 1; }
.match-lab legend { margin-bottom: .5rem; font-size: .92rem; font-weight: 600; }
.match-postings, .match-items ul { display: grid; gap: .4rem; }
.match-postings label, .match-item { display: flex; align-items: flex-start; gap: .6rem; min-height: 2.75rem; padding: .5rem .7rem; border: 1px solid var(--color-rule); border-radius: .6rem; cursor: pointer; }
.match-postings label:has(input:checked), .match-item:has(input:checked) { border-color: #b7c4f0; background: var(--color-accent-wash); }
.match-postings label:has(input:focus-visible), .match-item:has(input:focus-visible) { outline: 3px solid #7772eb; outline-offset: 2px; }
.match-lab input { flex: none; width: 1rem; height: 1rem; margin-top: .25rem; accent-color: var(--color-accent); }
.landing .match-lab input:focus-visible { outline: none; }
.match-postings label > span, .match-item > span { display: grid; min-width: 0; }
.match-postings strong { font-size: .95rem; font-weight: 600; }
.match-item strong { font-family: var(--font-serif); font-size: .98rem; font-weight: 560; }
.match-postings small, .match-item small { color: var(--muted); font-size: .8rem; }
.match-result { grid-column: 2; grid-row: 1 / span 2; min-width: 0; padding-left: 1.4rem; border-left: 1px solid var(--line); }
.match-result-title { margin-bottom: .75rem; font-weight: 600; }
.match-note { grid-column: 1 / -1; color: var(--muted); font-size: .84rem; }

.kana-lab { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.15fr); gap: .7rem 1rem; align-items: end; max-width: 27rem; margin-top: 1.5rem; padding: 1rem; border: 1px solid var(--color-rule); border-radius: .9rem; background: var(--color-sheet); }
.kana-lead, .kana-note { grid-column: 1 / -1; color: var(--muted); font-size: .84rem; }
.kana-note { font-size: .8rem; }
.kana-field { display: grid; gap: .35rem; font-size: .9rem; font-weight: 600; }
.kana-field input { width: 100%; min-height: 2.75rem; padding: .45rem .75rem; border: 1px solid #c7cfde; border-radius: .5rem; background: #fafbfe; font: 1.05rem/1.4 var(--font-serif); }
.kana-result dl { display: grid; gap: .3rem; }
.kana-result dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: .75rem; padding-bottom: .3rem; border-bottom: 1px solid var(--line); }
.kana-result dt { color: var(--muted); font-size: .8rem; }
.kana-result dd { font-size: 1.05rem; font-weight: 600; }
.kana-result p { color: var(--muted); font-size: .86rem; }

.privacy-band { background: var(--navy); color: #fff; }
.privacy { padding-block: clamp(3.5rem,7vw,6rem); }
.privacy h2 { font-size: clamp(1.85rem,3.15vw,2.6rem); font-weight: 600; line-height: 1.27; letter-spacing: -.065em; }
.privacy ul { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 1.5rem clamp(1rem,2.5vw,2.25rem); margin-top: 2.2rem; }
.privacy li { display: grid; align-content: start; gap: .5rem; padding-top: 1rem; border-top: 1px solid rgb(255 255 255 / .22); }
.privacy li svg { color: #aebdff; }
.privacy h3 { font-size: 1.02rem; font-weight: 600; }
.privacy li p { color: rgb(255 255 255 / .78); font-size: .92rem; line-height: 1.7; }
.privacy-link { display: inline-flex; align-items: center; min-height: 2.75rem; margin-top: 1.6rem; color: #fff; font-weight: 600; text-decoration: underline; text-underline-offset: .28em; }
.landing .privacy-band a:focus-visible { outline-color: #c7cdff; }

.closing { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1.5rem 2.5rem; padding-block: clamp(3.5rem,7vw,6rem); }
.closing h2 { font-size: clamp(1.7rem,2.8vw,2.5rem); font-weight: 600; line-height: 1.3; letter-spacing: -.06em; }
.closing p { max-width: 32rem; margin-top: .75rem; color: var(--muted); line-height: 1.75; }
.closing .hero-actions { margin-top: 0; }

@media (max-width: 56rem) {
  .feature, .feature[data-media="left"] { grid-template-columns: minmax(0,1fr); grid-template-areas: "copy" "media"; gap: 1.75rem; }
  .landing .feature-index ul, .privacy ul { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@media (max-width: 45rem) {
  .match-lab { grid-template-columns: minmax(0,1fr); }
  .match-result { grid-column: 1; grid-row: auto; padding: 1rem 0 0; border-left: 0; border-top: 1px solid var(--line); }
}
@media (max-width: 34rem) {
  .feature-index small { display: none; }
  .feature-index a { min-height: 3.5rem; gap: .6rem; padding: .7rem .5rem; }
  .feature-index .tool-icon { width: 2.25rem; height: 2.25rem; }
  .privacy ul { grid-template-columns: minmax(0,1fr); }
  .closing { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 29rem) { .kana-lab { grid-template-columns: minmax(0,1fr); } }
```

## 4. 영상 제작 설계

### 4.1 방식: 프레임 캡처 + ffmpeg (Playwright `recordVideo`는 쓰지 않는다)

**`recordVideo`를 쓰지 않는 이유**
- 결과가 VP8 webm이다(`-b:v 1M -deadline realtime -speed 8`, JPEG q90 화면 전송). 글자가 흐려지고, 다시 H.264로 바꾸면 손실이 두 번 생긴다.
- 크기를 따로 주지 않으면 800×800 안으로 줄어든다.
- 실시간 녹화라서 시간 흐름이 매번 달라진다.

**대신 이렇게 녹화한다**
- `deviceScaleFactor: 2`로 `page.screenshot({clip})`을 PNG로 장면마다 찍는다.
- 각 프레임에 보여 줄 시간(ms)을 붙여 ffmpeg concat 목록으로 H.264를 만든다.
- 그러면 글자는 선명하고 시간은 결정적이며, 크기 예산도 맞출 수 있다.
- 마우스 커서는 녹화용 덧그림으로 페이지에 넣는다. 화면 자체는 실제 앱 그대로다.

### 4.2 실행

```bash
cd apps/web
npm run build
npx next start -p 3210 -H 127.0.0.1            # 별도 셸 또는 백그라운드. dev 서버 금지(개발 표시가 찍힘)
LANDING_BASE_URL=http://127.0.0.1:3210 CHROME_PATH=/usr/bin/google-chrome npm run media:landing
npm run media:landing -- japan-es               # 한 클립만
```

환경 변수(괄호 안은 기본값)
- `LANDING_BASE_URL`(`http://127.0.0.1:3210`)
- `CHROME_PATH`(없으면 Playwright 기본 Chromium)
- `FFMPEG`(`ffmpeg`)
- `LANDING_MEDIA_MAX_KB`(300)
- `KEEP_FRAMES=1`: 프레임 폴더를 지우지 않고 경로를 출력한다.

시작 전 확인
- `fetch(BASE + "/")`이 실패하면 "먼저 `npm run build && npx next start -p 3210 -H 127.0.0.1`을 실행하세요"를 출력하고 1로 끝낸다.
- `ffmpeg -version`이 실패해도 마찬가지로 끝낸다.

### 4.3 파일과 도구

- `apps/web/scripts/lib/reel.mjs`: 프레임 녹화기 `Reel`과 `encode()`.
- `apps/web/scripts/record-landing-media.mjs`:
  - 클립 네 개, 시드, 실행 진입점이 있다.
  - `import { chromium } from "@playwright/test"`를 쓴다.
  - 시드 계산을 위해 `../src/lib/experiences.ts`(`readRecord`)와 `../src/lib/japanese.ts`(`translationFields`, `fingerprint`, `parseJapanese`, `summarize`)를 직접 import한다.
- `package.json` scripts에 `"media:landing": "node scripts/record-landing-media.mjs"`를 더한다.

**`Reel` API** (모두 `async`)

```js
const ease = t => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export class Reel {
  constructor(page, { dir, crop })          // crop: {x,y,width,height} 뷰포트 CSS px
  settle()        // page.evaluate: rAF 두 번 → document.fonts.ready
  frame(ms)       // settle → placeCursor(현재 위치) → screenshot({path, clip: crop, animations:"disabled"}) → frames.push({file, ms})
  hold(ms)        // frame(ms)
  moveTo(x, y, {steps=12, ms=40})          // 단계마다 page.mouse.move + 커서 이동 + frame(ms), ease 적용
  click(locator, {steps=12})               // locator.click({trial:true}) → 중심점 계산 → moveTo → 링(scale .6, 투명도 .9) frame(40)
                                           // → 링(1, .6) frame(40) → page.mouse.click(x,y) → 링 끔
  type(text, {perFrame=2, ms=80})          // Array.from(text)를 2글자씩 page.keyboard.type → frame(ms)
  alignTop(locator, offset=24)             // 프레임 없이 window.scrollBy로 요소 윗변을 crop.y+offset에 맞춤
  scrollBy(delta, {steps=8, ms=40})        // window.scrollTo(start + delta*ease) → frame(ms)
  scrollIntoCrop(locator, {align:"start"|"end"|"center", margin=24, steps=8, ms=40})
  scrollFrame(frame, {steps=12, ms=40})    // iframe 문서를 맨 아래까지 부드럽게
  posterShot()                             // 커서 숨김 → poster.png를 같은 clip으로 저장(영상 프레임에는 넣지 않음)
  park()                                   // moveTo(crop.x+crop.width-48, crop.y+crop.height*.5, {steps:6})
}
```

- 시작 시 커서는 `park()` 위치에 둔다.
- 오른쪽 아래(재생 버튼이 덮는 자리)에는 중요한 내용이 오지 않게 한다.
- 보여 줄 시간은 40ms 배수로 정한다(출력이 25fps).

**커서 덧그림**: `page.evaluate`에 넘기는 함수다. 바깥 변수를 쓰지 않는다.

```js
function placeCursor({ x, y, ring, hidden }) {
  const host = document.querySelector("dialog[open]") ?? document.body; // 모달(top layer) 위에도 보이게
  let cursor = document.getElementById("rec-cursor");
  if (!cursor) {
    cursor = document.createElement("div");
    cursor.id = "rec-cursor";
    cursor.setAttribute("aria-hidden", "true");
    cursor.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none";
    cursor.innerHTML = '<span data-ring style="position:absolute;left:-16px;top:-16px;width:32px;height:32px;border-radius:50%;border:2px solid #344dbe;background:rgb(52 77 190 / .16);opacity:0"></span>'
      + '<svg width="24" height="24" viewBox="0 0 24 24" style="position:absolute;left:-4px;top:-2.5px;overflow:visible;filter:drop-shadow(0 1px 1.5px rgb(23 36 58 / .45))">'
      + '<path d="M4 2.5v16.2l4.3-4.1 2.9 6.6 2.9-1.3-2.9-6.5h6z" fill="#fff" stroke="#17243a" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  }
  if (cursor.parentNode !== host) host.append(cursor);
  cursor.style.display = hidden ? "none" : "block";
  cursor.style.transform = `translate(${x}px, ${y}px)`;
  const r = cursor.querySelector("[data-ring]");
  r.style.opacity = ring ? String(ring.opacity) : "0";
  r.style.transform = `scale(${ring ? ring.scale : 1})`;
}
```

- 대화상자가 닫히면 커서도 함께 지워진다. 다음 `frame()`이 body에 다시 만든다.

### 4.4 공통 녹화 조건

- 브라우저: `chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true })`.
- 클립마다 새 컨텍스트를 만든다.

  ```js
  browser.newContext({ viewport: { width: 1024, height: 800 }, deviceScaleFactor: 2, locale: "ko-KR",
    timezoneId: "Asia/Seoul", colorScheme: "light", reducedMotion: "no-preference",
    serviceWorkers: "block", bypassCSP: true })
  ```

- 네트워크 흉내:
  - `context.route("**/_allauth/**", …)`는 status 200, JSON 본문 `{status:401,data:{},meta:{is_authenticated:false}}`를 돌려준다. 이렇게 하면 "로그인 안 함" 상태가 되어 저장 위치는 이 브라우저, AI 안내는 "로그인 후"로 나온다.
  - `context.route("**/api/v1/**", …)`는 503과 `{detail:"offline"}`을 돌려준다.
- 시드: `tests/browser/japan.spec.mjs`와 같은 방식이다.

  ```js
  context.addInitScript(pairs => { if (!sessionStorage.getItem("intro-media-seeded")) {
    for (const [k, v] of pairs) localStorage.setItem(k, v); sessionStorage.setItem("intro-media-seeded", "1"); } }, pairs)
  ```

- 잘라낼 영역(crop):
  - `main#main`의 boundingBox를 기준으로 `{x: Math.round(main.x + (main.width - 720) / 2), y: 160, width: 720, height: 480}`로 잡는다. 1024 화면에서 x는 272다.
  - 세로 가운데에 두는 이유는 모달 대화상자가 뷰포트 가운데에 뜨기 때문이다.
- 출력 크기: 1440×960 PNG를 1200×800으로 줄인다. 랜딩에서는 약 686px로 보이므로 글자가 원래 크기의 약 95%다.
- 글꼴:
  - 첫 프레임 전에 `document.fonts.ready`를 기다린다.
  - 입력할 문장은 `document.fonts.load('400 16px "IBM Plex Sans KR"', 문장)`, `600`, `'400 16px "Hahmlet Variable"'`로 미리 받는다.
  - 프레임마다 `settle()`을 거친다.

### 4.5 시드 데이터 (모두 가상)

`RESUME`은 `intro.resume.source.v1`에 `JSON.stringify` 해서 넣는다.

```json
{"name":"김지원","nameEn":"Kim Jiwon","birthDate":"2002-03-14","phone":"010-1234-5678","email":"jiwon@example.com",
 "postcode":"04001","region":"서울특별시","city":"마포구","addressDetail":"한빛로 12, 302호",
 "school":"한빛대학교","major":"컴퓨터공학과",
 "body":"사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다. 배차 대시보드의 첫 화면 표시 시간을 4.2초에서 1.6초로 줄였고, 해커톤에서는 키보드만으로 쓸 수 있는 무장애 지도를 만들었습니다.",
 "motivation":"현장의 대기 시간을 줄이는 서비스 개발에 기여하고 싶습니다.",
 "entries":[
  {"id":"career-main","kind":"career","title":"가온물류","role":"프론트엔드 인턴","period":"2025.07 – 2025.12",
   "action":"배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.","result":"첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.","links":[]},
  {"id":"project-main","kind":"project","title":"무장애 지도 서비스","role":"팀장, 프론트엔드","period":"2025.05",
   "action":"스크린 리더 사용자를 인터뷰하고 모든 기능을 키보드만으로 쓸 수 있게 설계했습니다.",
   "result":"교내 해커톤 28개 팀 가운데 우수상을 받았습니다.","links":[{"id":"link-1","url":"https://example.com/barrier-free-map"}]}]}
```

- `RESUME_BLANK_CAREER`: `RESUME`과 같고 `career-main`의 `action`, `result`만 `""`이다.
- `JA`는 `intro.resume.ja.v1`에 넣는다.
  - `sources`는 스크립트가 만든다: `Object.fromEntries(translationFields(readRecord(JSON.stringify(RESUME))).map(f => [f.path, fingerprint(f.text)]))`.
  - 넣기 전에 `summarize(record, parseJapanese(raw)).pending.length === 0`과 `current === 16`을 확인하고, 아니면 멈춘다(노드로 미리 계산해 확인함).

```json
{"profile":{"name":"キム ジウォン","kana":"キム ジウォン","school":"ハンビッ大学","major":"コンピュータ工学科",
  "body":"ユーザーの待ち時間を減らすフロントエンドエンジニアです。配車ダッシュボードの初期表示を4.2秒から1.6秒に短縮し、ハッカソンではキーボードだけで使えるバリアフリー地図を作りました。",
  "motivation":"現場の待ち時間を減らすサービスの開発に貢献したいと考えています。"},
 "entries":{
  "career-main":{"title":"ガオン物流","role":"フロントエンドインターン","period":"2025.07 – 2025.12","action":"配車ダッシュボードに仮想スクロールとメモ化を導入しました。","result":"初期表示時間を4.2秒から1.6秒に短縮しました。"},
  "project-main":{"title":"バリアフリー地図サービス","role":"チームリーダー、フロントエンド","period":"2025.05","action":"スクリーンリーダー利用者にインタビューし、すべての機能をキーボードだけで使えるよう設計しました。","result":"学内ハッカソン28チーム中、優秀賞を受賞しました。"}},
 "sources":"(계산값)"}
```

- 입력 문장은 `ACTION = RESUME.entries[0].action`, `RESULT = RESUME.entries[0].result`로 둔다.

### 4.6 클립별 대본

공통: 각 클립의 마지막 단계는 `posterShot()` 다음 `encode()`다.

**① `resume-write`**: `/dashboard`, 시드 `RESUME_BLANK_CAREER`, 약 8.6초

준비(녹화하지 않음)
- h1 "내 이력서"와 `getByRole("status").filter({hasText:"브라우저에 자동 저장"})`이 보일 때까지 기다린다.
- `ACTION`, `RESULT` 글꼴을 미리 받는다.
- `alignTop(page.locator(".language-switch"), 24)`.

| # | 동작 | 시간 |
|---|---|---|
| 1 | hold(첫 화면: 한국어 원본/일본어 지원용, 작성 항목 칩, ✓ 브라우저에 자동 저장, 인적 사항 시작) | 1120 |
| 2 | `click(getByRole("navigation",{name:"이력서 작성 항목"}).getByRole("link",{name:"경력",exact:true}))` | 560 |
| 3 | `alignTop(page.locator("#career"), 20)` → hold | 480 |
| 4 | `card = page.locator("#entry-career-main")`, `click(card.getByLabel("담당 업무",{exact:true}))` | 560 |
| 5 | `type(ACTION)` | ≈1280 |
| 6 | hold | 360 |
| 7 | `click(card.getByLabel("주요 성과",{exact:true}))` | 560 |
| 8 | `type(RESULT)` | ≈1120 |
| 9 | `park()` → hold | 240 + 2200 |

검증: 두 입력칸 값, 그리고 `localStorage["intro.resume.source.v1"]`에 `ACTION`이 들어 있는지 본다.

**② `form-autofill`**: `/apply-assist`, 시드 `RESUME`, 약 8.6초

준비
- 제목 "채용 양식에 작성"과 글자 "저장한 이력서 사용 중"이 보일 때까지 기다린다.
- `sheet = page.locator("section.sheet").filter({has: page.getByRole("heading",{name:"대상 양식"})})`, `alignTop(sheet, 16)`.

| # | 동작 | 시간 |
|---|---|---|
| 1 | hold | 800 |
| 2 | `click(getByRole("button",{name:"경력형 예시"}))`. 이어서 iframe `iframe[title="대상 지원서 예시"]` 안의 "경력 중심 지원서"를 기다리고, `getByRole("button",{name:"빈칸 자동 작성"}).click({trial:true})`로 준비됐는지 확인 | 560 |
| 3 | hold(빈 양식) | 640 |
| 4 | `scrollIntoCrop(빈칸 자동 작성 버튼, {align:"end", margin:28})` | 320 |
| 5 | `click(빈칸 자동 작성)` → `getByRole("dialog",{name:"지원서 자동 작성에 동의할까요?"})`를 기다림 | 560 |
| 6 | hold(동의 문구) | 1440 |
| 7 | `click(dialog.getByRole("button",{name:"동의하고 자동 작성"}),{steps:10})` → `getByRole("status").filter({hasText:"개 입력"})`을 기다림 | 480 |
| 8 | `scrollIntoCrop(iframe, {align:"start", margin:12})` → hold | 320 + 800 |
| 9 | `scrollFrame(iframe 프레임, {steps:10})` | 400 |
| 10 | `park()` → hold | 240 + 2000 |

검증: iframe 안 `#candidate`가 "김지원", `#duties`가 `ACTION`, `#impact`가 `RESULT`인지 본다.
- iframe 프레임은 `(await iframe.elementHandle()).contentFrame()`으로 얻는다.

**③ `japan-es`**: `/apply-assist`, 시드 `RESUME`과 `JA`, 약 8.8초

준비
- `getByRole("button",{name:"일본 ES 예시"})`를 누른다. 녹화하지 않는다.
- iframe `getByLabel("姓")`과 `page.locator(".japanese-strip").filter({hasText:"일본어 16개"})`를 기다린다.
- `alignTop(page.locator("#ja > p"), 16)`.

| # | 동작 | 시간 |
|---|---|---|
| 1 | hold(안내 문장과 빈 ES) | 1040 |
| 2 | `scrollIntoCrop(빈칸 자동 작성, {align:"end", margin:28})` → hold(일본어판 안내 줄) | 320 + 880 |
| 3 | `click(빈칸 자동 작성)` → 대화상자 → hold | 560 + 1200 |
| 4 | `click(동의하고 자동 작성,{steps:10})` → iframe `getByLabel("姓")` 값이 "キム"가 될 때까지 기다림 | 480 |
| 5 | `scrollIntoCrop(iframe, {align:"start", margin:12})` → hold | 320 + 1040 |
| 6 | `scrollFrame(…, {steps:12})` | 480 |
| 7 | `park()` → hold | 240 + 2200 |

검증 항목
- 姓 "キム", `getByLabel("名",{exact:true})` "ジウォン", セイ "キム", メイ "ジウォン".
- `getByLabel("自己PR（400字以内）")`이 `JA.profile.body`.
- `input[name=university]`가 "ハンビッ大学".
- 실제로 채워진 칸이 description과 다르면 description을 실제에 맞게 고친다.

**④ `overview-check`**: `/overview`, 시드 `RESUME`, 약 6.1초

준비
- `region "진행 중인 지원서"`가 나올 때까지 기다린다.
- `alignTop(page.locator("main header").first(), 24)`.
- `hanbit = region.getByRole("listitem").filter({has: page.getByRole("heading",{name:"한빛테크"})})`.

| # | 동작 | 시간 |
|---|---|---|
| 1 | hold(인사말, 목록, 누리소프트 행) | 1120 |
| 2 | `scrollIntoCrop(hanbit, {align:"start", margin:16})` → hold | 320 + 480 |
| 3 | `click(hanbit.locator("summary"))` → `hanbit.locator("details[open]")`을 기다림 → hold | 560 + 400 |
| 4 | `scrollIntoCrop(hanbit.locator("summary"), {align:"start", margin:8})` | 320 |
| 5 | `park()` → hold | 240 + 2640 |

검증: details 안에 "아직 비어 있어요"와 "3자 초과"가 있는지 본다.

### 4.7 인코딩과 예산

`encode(reel, {name, outDir: "public/media", maxKB})`

1. `frames.ffconcat`를 만든다.
   - 첫 줄은 `ffconcat version 1.0`.
   - 프레임마다 `file '<절대경로>'`와 `duration <ms/1000 소수 3자리>`를 적는다.
   - 마지막 프레임을 `duration` 없이 한 번 더 적는다. concat의 마지막 길이 무시 문제 때문이다.
2. 다음 순서로 인코딩을 시도하고, 크기가 `maxKB` 이하가 되면 멈춘다: `[1200×800, crf 27]`, `[1200×800, 30]`, `[1200×800, 33]`, `[960×640, 30]`, `[960×640, 33]`.

   ```bash
   ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i frames.ffconcat \
     -vf "fps=25,scale=1200:800:flags=lanczos,format=yuv420p" \
     -c:v libx264 -preset veryslow -tune animation -crf 27 -g 250 -x264-params scenecut=0 \
     -movflags +faststart -an public/media/<name>.mp4
   ```

   - 다섯 번 모두 넘으면 "대본의 정지·스크롤 프레임을 줄이세요"라는 오류로 멈춘다.
3. 포스터는 `poster.png`에서 영상과 같은 크기로 만든다. 품질 80 → 70 → 60 순서로 시도하고 120KB 이하가 되면 멈춘다.

   ```bash
   ffmpeg -y -hide_banner -loglevel error -i poster.png -vf "scale=1200:800:flags=lanczos" \
     -c:v libwebp -preset text -quality 80 -compression_level 6 public/media/<name>.webp
   ```

4. 실행이 끝나면 클립별로 길이(초), 크기(px), mp4 KB, webp KB를 한 줄씩 출력한다.

**미디어 예산**

| 항목 | 기준 |
|---|---|
| 새 mp4 4개 | 각 300KB 이하, 목표 150–250KB, 6–9초 |
| 새 webp 4개 | 각 120KB 이하 |
| 첫 화면(1280×800)에서 받는 미디어 | 히어로 포스터·영상(112KB) + 화면 가까운 포스터 최대 1개 |
| 끝까지 스크롤했을 때 | 1.7MB 이하, 목표 약 1.1MB |

`<video width={1200} height={800}>`는 960×640으로 떨어져도 바꾸지 않는다. 비율이 3:2로 같다.

### 4.8 결과 확인

- `ffprobe -v error -show_entries stream=codec_name,profile,width,height,pix_fmt -show_entries format=duration,size -of compact public/media/<name>.mp4`
  - h264, High, yuv420p, 길이 6–9.5초여야 한다.
- 클립마다 1·4·8초 지점 프레임을 뽑아 Read로 열어 본다.
  - 명령: `ffmpeg -v error -ss 4 -i public/media/<name>.mp4 -frames:v 1 /tmp/check-<name>-4.png`
  - 볼 것: 글자가 깨졌는지, 대체 글꼴이 섞였는지, 커서와 대화상자가 보이는지, 실제 개인정보가 없는지.
  - 포스터 webp도 Read로 연다.

## 5. 인터랙티브 요소 설계

### 5.1 `FeatureVideo`

**파일**: `src/components/landing/feature-video.tsx`(`"use client"`). `writing-preview.tsx`는 지운다.

**props**

```ts
type FeatureVideoProps = {
  src: string; poster: string; width: number; height: number;
  name: string;          // 짧은 이름. video aria-label, 버튼 이름 `${name} 재생` / `${name} 일시정지`
  caption: string;       // figcaption
  description: string;   // sr-only <p>, video aria-describedby
  tab?: ReactNode;       // 아이콘+화면 이름(서버에서 JSX로 넘김). 없으면 탭 없음
  priority?: boolean;    // 히어로: preload="metadata", 포스터 즉시
  id?: string; className?: string;
};
```

**동작 핵심**: 이대로 쓴다. 효과 안에서 setState를 바로 부르지 않고, 렌더 중에 ref를 읽지 않는다.

```tsx
const QUERY = "(prefers-reduced-motion: reduce)";
function subscribe(notify: () => void) { const m = window.matchMedia(QUERY); m.addEventListener("change", notify); return () => m.removeEventListener("change", notify); }

const ref = useRef<HTMLVideoElement>(null);
const userPaused = useRef(false);
const descriptionId = useId();
const systemReduce = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => true);
const autoPlay = !systemReduce && !useDisplayPreference("reduceMotion");
const [near, setNear] = useState(priority);
const [playing, setPlaying] = useState(false);

useEffect(() => {               // 포스터는 화면 반 개 앞에서 붙인다
  if (priority) return;
  const video = ref.current; if (!video) return;
  const observer = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) { setNear(true); observer.disconnect(); }
  }, { rootMargin: "50% 0px" });
  observer.observe(video);
  return () => observer.disconnect();
}, [priority]);

useEffect(() => {               // 절반 이상 보일 때만 재생, 벗어나면 정지
  const video = ref.current; if (!video) return;
  if (!autoPlay) video.pause();
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio >= 0.5) { if (autoPlay && !userPaused.current) void video.play().catch(() => {}); }
    else if (!video.paused) video.pause();
  }, { threshold: [0, 0.5] });
  observer.observe(video);
  return () => observer.disconnect();
}, [autoPlay]);

function toggle() {
  const video = ref.current; if (!video) return;
  if (video.paused) { userPaused.current = false; void video.play().catch(() => {}); }
  else { userPaused.current = true; video.pause(); }
}
```

**마크업**
- `figure.feature-video(+className, id)` 안에 다음을 차례로 둔다.
  - `{tab && <p className="feature-video-tab">{tab}</p>}`
  - `div.feature-video-frame`
    - `<video ref width height muted playsInline loop preload={priority ? "metadata" : "none"} poster={near ? poster : undefined} aria-label={name} aria-describedby={descriptionId} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>` + `<source type="video/mp4">` + `<a href={src}>{name} 파일 열기</a>`
    - `button.feature-video-toggle`, `aria-label` = `` `${name} ${playing ? "일시정지" : "재생"}` ``, 아이콘은 `Pause`/`Play` size 18, `aria-hidden`
  - `figcaption`
  - `p.sr-only#descriptionId`
- `controls`와 `autoPlay` 속성은 쓰지 않는다.

**접근성**
- 버튼은 Tab으로 들어가고 Enter·Space로 누른다. 이름이 상태에 따라 바뀐다.
- 그림 이름은 figcaption에서 온다. 소리 없는 영상이므로 description이 텍스트 대안이다.
- 동작 줄이기에서는 자동 재생하지 않는다. 사용자가 누르면 재생하고, 화면 밖으로 나가면 멈춘다.

### 5.2 `FeatureIndex`, `SiteList` (서버 컴포넌트)

- `components/landing/feature-index.tsx`
  - 3.4의 6개 항목 배열로 만든다.
  - 구조: `<nav className="feature-index wrap" aria-label="기능 바로가기"><ul><li><a href="#resume"><span className="tool-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span><span><strong>…</strong><small>…</small></span></a></li>…</ul></nav>`
  - 그 뒤에 `<p className="media-note wrap">…</p>`를 같은 컴포넌트에서 돌려준다(Fragment).
- `components/landing/site-list.tsx`
  - `import { countries, sites } from "@/lib/job-sites"`.
  - 구조: `<div className="site-list"><p className="site-list-title" id="site-list-title">…</p><dl aria-labelledby="site-list-title">{countries.map(c => <div key><dt>{c.ko}</dt>{sites.filter(s => s.country === c.id).map(s => <dd key={s.id}>{s.name}</dd>)}</div>)}</dl><p className="site-list-note">…</p></div>`

### 5.3 `MatchDemo`와 `lib/landing-demo.ts`

**`src/lib/landing-demo.ts`**: 순수 모듈. 노드 테스트용으로 `./mock-data.ts`, `./vault-items.ts`처럼 `.ts` 확장자를 붙여 import한다.

```ts
function item(id: string, kind: VaultItemKind, title: string, extra: Partial<VaultItem> = {}): VaultItem {
  return { id, kind, title, detail: "", level: "", category: "", org: "", period: "", links: [], star: null, tags: [], updated: "", ...extra };
}
export const DEMO_RESUME: ResumeLike = { profile: { name: "" }, entries: [{ id: "career-main", kind: "career", title: "가온물류",
  role: "프론트엔드 인턴", period: "2025.07 – 2025.12", action: "배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.",
  result: "첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.", links: [] }] };
export const DEMO_ITEMS: VaultItem[] = [
  item("react", "skill", "React", { level: "confident" }),
  item("typescript", "skill", "TypeScript", { level: "used" }),
  item("python", "skill", "Python", { level: "learning" }),
  item("hackathon", "activity", "교내 해커톤 우수상", { category: "award", org: "한빛대학교", period: "2025.05",
    detail: "무장애 지도 서비스를 만들며 스크린 리더 사용자를 인터뷰하고, 모든 기능을 키보드로 쓸 수 있게 웹 접근성을 설계했어요." }),
  item("teamwork", "trait", "기준을 먼저 맞추는 협업", { detail: "의견이 갈리면 판단 기준부터 정하고, 3시간마다 동료와 진행 상황을 맞췄어요." }),
];
export const DEMO_DEFAULT_REFS = ["entry:career-main", "item:react", "item:typescript"];
export const DEMO_POSTINGS: Posting[] = postings.filter(p => p.id === "hanbit-frontend" || p.id === "nuri-backend");
export function demoCards(): BankCard[] { return bankCards(DEMO_RESUME, DEMO_ITEMS); }
```

`matchPosting`을 노드에서 실제로 돌려 확인한 결과다(필수/우대/인재상).

| 공고 | 선택 | 결과 | 공고에 없는 내 기술 |
|---|---|---|---|
| 한빛테크 | 기본 | 2/2, 0/3, 0/3 | — |
| 한빛테크 | 기본 + 해커톤 | 2/2, 1/3, 2/3 | — |
| 한빛테크 | 기본 + 해커톤 + 협업 | 2/2, 1/3, 3/3 | — |
| 누리소프트 | 기본 + 해커톤 | 0/2, 0/2, 1/2 | React, TypeScript |
| 누리소프트 | 기본 + 해커톤 + Python | 1/2, 0/2, 1/2 | — |

**`components/landing/match-demo.tsx`** (`"use client"`)
- `const cards = demoCards()`는 모듈 상수로 둔다.
- 상태:
  - `postingId`, 기본값 `"hanbit-frontend"`
  - `selected: string[]`, 기본값 `DEMO_DEFAULT_REFS`
- 공고 고르기: `fieldset.match-postings`, `legend` "비교할 공고". 공고마다 `label` 안에 다음을 둔다.
  - `input type="radio" name="match-demo-posting"`
  - `<span><strong>{company}</strong><small>{role}</small></span>`
- 항목 고르기: `fieldset.match-items`, `legend` "보관함에서 고르기". `ul` 안에 카드마다 `label.match-item`을 둔다.
  - `input type="checkbox"`
  - `<span>` 안에 순서대로:
    - `<small>`: 종류. 이력서 카드는 "이력서 경력", 나머지는 `CARD_KIND_LABEL[kind][0]`.
    - `<strong>`: `title`.
    - `<small>`: 설명. 기술은 `LEVEL_LABEL[level][0]`, 경력은 `subtitle`, 활동은 `period`, 강점은 비워 둔다.
- 결과: `div.match-result` 안에 `<p className="match-result-title">{company} 공고와 비교</p>`와 `<MatchSummary target={postingTarget(posting)} cards={선택 카드} />`를 둔다.
  - 기존 `components/vault/match-summary.tsx`를 그대로 쓴다. `aria-live="polite"`, h3 그룹, 형광펜 칩이 이미 들어 있다.
- 아래 문구 `p.match-note`: "AI 없이 이 기기에서 비교해요. 실제 보관함에서는 내 항목으로 비교하고, 로그인하면 AI 추천도 받을 수 있어요."
- 키보드: 공고는 화살표로 바꾸고, 항목은 Space로 켜고 끈다. 초점은 label에 3px 테두리로 보인다.

### 5.4 `KanaDemo`

**파일**: `components/landing/kana-demo.tsx`(`"use client"`). `suggestKana`, `toHiragana`(`@/lib/japanese`)를 쓴다.

**상태**: `name`, 기본값 "김지원".

**마크업**: `div.kana-lab` 안에 차례로 둔다.
- `p.kana-lead`: "이름을 넣으면 일본 지원서에 쓸 읽기를 제안해요."
- `div.kana-field`
  - `<label htmlFor={useId}>한글 이름</label>`
  - `<input value maxLength={20} autoComplete="off" spellCheck={false} lang="ko">`
- `div.kana-result role="status"`
  - 읽기가 있으면 `dl`을 그린다: `dt lang="ja"` "フリガナ"/`dd lang="ja"` 가타카나, `dt` "ふりがな"/`dd` 히라가나.
  - 읽기가 없으면 `p`를 그린다. 이름이 비었으면 "이름을 넣으면 읽기를 제안해요.", 한글이 아니면 "한글로 쓴 이름을 넣어 보세요."
- `p.kana-note`: "AI 없이 이 기기에서 만들어요. 제출 전에 꼭 확인하세요."

확인된 값
- "김지원" → キム ジウォン / きむ じうぉん
- "박서연" → パク ソヨン

### 5.5 `RuleDemo`

- 컴포넌트는 바꾸지 않는다.
- 섹션 마크업만 `feature`로 옮기고, 미디어를 왼쪽(`data-media="left"`)에 둔다.

## 6. 구현 단계

**새 파일**
- `apps/web/scripts/record-landing-media.mjs`
- `apps/web/scripts/lib/reel.mjs`
- `apps/web/public/media/{resume-write,form-autofill,japan-es,overview-check}.{mp4,webp}`
- `apps/web/src/components/landing/feature-video.tsx`
- `apps/web/src/components/landing/feature-index.tsx`
- `apps/web/src/components/landing/site-list.tsx`
- `apps/web/src/components/landing/match-demo.tsx`
- `apps/web/src/components/landing/kana-demo.tsx`
- `apps/web/src/lib/landing-demo.ts`
- `apps/web/src/lib/landing-demo.test.ts`
- `apps/web/src/app/landing-features.css`
- `docs/design/landing-showcase.md`

**수정**
- `src/app/page.tsx`: main 안쪽만.
- `src/app/landing.css`: 3.6.
- `package.json`
  - `test` 목록 끝에 `src/lib/landing-demo.test.ts`를 더한다.
  - `media:landing` 스크립트를 더한다.
- `tests/browser/landing.spec.mjs`: 기존 3개 테스트는 두고 뒤에 덧붙인다.
- `docs/02-ui-design.md`
- `apps/web/README.md`

**삭제**
- `src/components/landing/writing-preview.tsx`

**커밋**
1. `Add landing media recorder and record feature clips`: 스크립트 2개, `package.json`의 `media:landing`, 미디어 8개.
2. `Add FeatureVideo, feature index and offline landing demos`: 컴포넌트 5개, `landing-demo.ts`와 테스트, `package.json`의 test 목록, 히어로를 `FeatureVideo`로 바꾸고 `writing-preview.tsx` 삭제(이 커밋에서 `page.tsx`는 히어로 import만 바꾼다).
3. `Rebuild the landing around feature sections`: `page.tsx`, `landing.css`, `landing-features.css`.
4. `Test and document the landing showcase`: `landing.spec.mjs`, `docs/02-ui-design.md`, README, 이 설계 문서.

**문서 수정 내용**
- `docs/02-ui-design.md`
  - 표의 `/` 행을 "첫 화면(기능 소개: 기능 바로가기, 실제 화면 영상 4개, 보관함 비교·이름 읽기·글자수 체험, 보안, 시작하기)"로 바꾼다.
  - "### 첫 화면" 절을 3.2 표로 바꾼다. E의 푸터 행은 그대로 옮긴다.
  - 그 아래에 적을 것:
    - 영상 규칙: 실제 화면, 가상 데이터, AI 결과 없음, 보일 때만 재생, 동작 줄이기 존중.
    - 체험 세 개 설명.
    - 다시 만드는 명령(4.2).
- README: "랜딩 영상 다시 만들기" 소절에 4.2 명령 세 줄을 적는다.

## 7. 테스트·검증

**단위** `src/lib/landing-demo.test.ts` (`node:test`)
- `demoCards().map(c => c.ref)`가 `["entry:career-main","item:react","item:typescript","item:python","item:hackathon","item:teamwork"]`인지 본다.
- 5.3 표의 다섯 경우를 `matchPosting(postingTarget(p), cards)`로 돌려 숫자를 확인하고, 누리소프트의 `extraSkills`가 `["React","TypeScript"]`인지 본다.
- 모든 카드의 `links.length === 0`인지 본다.

**브라우저** `tests/browser/landing.spec.mjs`에 덧붙인다.
1. 섹션 제목과 바로가기
   - `expect(page.locator("main h2")).toHaveText([...8개], {useInnerText:true})`. 8개는 3.4 순서의 h2를 `<br />` 자리에 공백을 넣어 적은 것이다(예: "지원서마다 다시 쓰던 칸을 한 곳에 모아요").
   - `navigation "기능 바로가기"`의 링크가 각각 `#resume`…`#rules`인지 본다.
   - "지원 현황"으로 시작하는 링크를 누르면 URL이 `#overview`로 끝나는지 본다.
2. 동작 줄이기(`page.emulateMedia({reducedMotion:"reduce"})`)
   - `main video`가 5개다.
   - `#how video`의 poster가 `/media/resume-workflow.webp`, preload가 `metadata`다.
   - 네 섹션은 `scrollIntoViewIfNeeded` 뒤에 `preload="none"`, poster가 `/\/media\/[a-z-]+\.webp$/`에 맞고, `aria-describedby`가 있고, 300ms 뒤에도 `paused === true`다.
   - `#autofill`의 "자동 작성 영상 재생" 버튼에 `focus()` 후 Enter를 누르면 "자동 작성 영상 일시정지"가 보인다. 다시 Enter를 누르면 "…재생"으로 돌아온다.
3. 자동 재생과 지연 로드(`reducedMotion:"no-preference"`, 1280×800)
   - `page.on("request")`로 `/media/` 요청을 모은다.
   - `networkidle` 시점에 `japan-es.*`와 `overview-check.*` 요청이 없다.
   - `#overview video`로 스크롤하면 `expect.poll(() => !paused)`가 true가 되고, `overview-check.webp` 요청이 생긴다.
   - 이때 `#resume video`는 paused다.
4. 앱 설정 존중
   - `addInitScript`로 `localStorage["intro.display.reduceMotion"]="1"`을 넣는다.
   - `#overview video`로 스크롤하고 500ms 뒤에도 paused다.
5. `MatchDemo` 키보드(`goto("/#vault")`)
   - "필수 기술 2/2 · 우대 기술 0/3 · 인재상 0/3"이 보인다.
   - "교내 해커톤 우수상" 체크박스에 focus 후 Space → checked, "필수 기술 2/2 · 우대 기술 1/3 · 인재상 2/3".
   - 한빛테크 라디오에 focus 후 ArrowDown → 누리소프트 checked, "필수 기술 0/2 · 우대 기술 0/2 · 인재상 1/2", "공고에 없는 내 기술: React, TypeScript".
6. `KanaDemo`
   - `getByLabel("한글 이름")`이 "김지원"이고, `#japan`의 `role=status`에 "キム ジウォン"과 "きむ じうぉん"이 있다.
   - 입력칸에서 Control+A 후 `keyboard.type("박서연")` → "パク ソヨン".
   - "Kim"을 입력하면 "한글로 쓴 이름을 넣어 보세요"가 나온다.
7. 레이아웃 흔들림
   - `networkidle`과 `document.fonts.ready` 뒤에 `PerformanceObserver({type:"layout-shift"})`로 `hadRecentInput`이 아닌 값을 더한다.
   - 여섯 섹션을 차례로 스크롤한 뒤 합이 0.02 미만인지 본다.
8. 화면 확인
   - 1280×800(reduce): 여섯 섹션을 차례로 스크롤해 포스터를 붙인 뒤 `page.screenshot({fullPage:true, path: testInfo.outputPath("landing-1280.png")})`.
   - `describe("휴대폰")` 390×844: `scrollWidth - clientWidth <= 0`, `landing-390.png`.

**명령**

```bash
cd /home/claude/intro/apps/web
npm run lint
npm test
npx next typegen && npx tsc --noEmit
npm run build
npx playwright test -c node_modules/.cache/playwright.chrome.config.mjs
# /tmp/playwright-results/**/landing-1280.png, landing-390.png를 Read로 열어 3.3 와이어프레임과 비교
ls -l public/media && for n in resume-write form-autofill japan-es overview-check; do ffprobe -v error -show_entries stream=codec_name,profile,width,height,pix_fmt -show_entries format=duration,size -of compact public/media/$n.mp4; done
```

## 8. 완료 기준

- [ ] 머리, 히어로 카피, 푸터(E)가 바뀌지 않았다. 히어로 영상은 `FeatureVideo`(`#how`)로 보이고, 재생/일시정지 버튼이 있다.
- [ ] 순서가 맞다: 기능 바로가기 6칸, media-note, 6섹션(3.2), 보안 띠, 시작하기. 문구가 3.4와 글자 단위로 같다.
- [ ] 새 영상 4개가 있다.
  - H.264 High, yuv420p, 소리 없음, 1200×800(또는 960×640), 6–9.5초, 각 300KB 이하.
  - 포스터 WebP는 각 120KB 이하이고, 커서가 없다.
  - 실제 앱 화면이고, 가상 데이터만 있고, AI 결과 장면이 없다.
  - `npm run media:landing`으로 다시 만들 수 있다.
- [ ] `FeatureVideo`가 5.1대로 동작한다.
  - 포스터는 화면 가까이에서 붙는다.
  - 절반 이상 보일 때만 재생한다.
  - 동작 줄이기(시스템·앱)에서는 자동 재생하지 않는다.
  - 버튼 이름이 상태를 따른다.
- [ ] `MatchDemo` 결과가 단위 테스트 표와 같다. `KanaDemo`와 `RuleDemo`가 키보드로 동작하고 초점이 보인다.
- [ ] 390px에서 가로 넘침이 없고, 레이아웃 흔들림이 0.02 미만이다.
- [ ] lint, 단위 테스트, typegen+tsc, build, 브라우저 테스트가 모두 통과한다. 문서와 README가 갱신됐다.

## 9. 위험·주의점

1. **E 충돌**
   - 푸터 JSX, 푸터 import·상수, 푸터 CSS, E가 고친 문서 줄을 건드리지 않는다.
   - E가 리뷰 중에 바뀌면 rebase한 뒤 푸터를 E 쪽으로 맞춘다.
2. **글꼴 조각**
   - IBM Plex Sans KR은 unicode-range 조각이 94개라서, 새 글자가 나오면 대체 글꼴로 한 프레임이 찍힐 수 있다.
   - 막는 방법: `settle()`(rAF 두 번 + fonts.ready)과 입력 문장 미리 받기를 빼지 않는다.
3. **모달은 top layer**
   - 커서를 `dialog[open]` 안으로 옮기지 않으면 동의 창 장면에서 커서가 사라진다(`placeCursor`).
4. **clip은 뷰포트 좌표**
   - 앵커 이동(`#career`)은 대상을 화면 맨 위로 보내서 crop 밖으로 나간다. 그래서 바로 `alignTop`으로 다시 맞춘다.
   - iframe 요소의 `boundingBox()`도 메인 뷰포트 좌표다.
5. **세션 흉내 필수**
   - 흉내 내지 않으면 "로그인 서버 연결 전"과 "AI 서버에 연결할 수 없어요"가 영상에 찍힌다.
   - dev 서버를 쓰지 말고 `next start`를 쓴다. dev는 개발 표시가 찍힌다.
6. **클릭 대기**
   - `page.mouse.click`은 요소가 준비될 때까지 기다리지 않는다. 반드시 `locator.click({trial:true})`를 먼저 부른다.
   - "빈칸 자동 작성"은 iframe이 다 로드된 뒤에야 켜진다.
7. **실제 개인정보 금지**
   - 시드는 4.5의 값만 쓴다(example.com, 가상 주소 "한빛로").
   - 녹화한 프레임에 사이드바나 계정 정보가 들어오지 않게 crop을 지킨다.
8. **크기**
   - 스크롤 단계와 대화상자 장면이 용량을 가장 많이 쓴다. 300KB를 넘으면 스크롤 단계(8)와 정지 시간을 줄인다.
   - `encode`가 960×640으로 떨어지는 것까지는 허용한다.
9. **재생 지원**
   - 오픈소스 Chromium은 H.264를 재생하지 못할 수 있다.
   - 브라우저 테스트는 `play`/`pause` 이벤트(버튼 이름)만 확인하므로 통과한다. 화면 확인은 Chrome으로 한다.
10. **React와 `muted`**: React는 `muted`를 SSR HTML 속성으로 쓰지 않는다. 그래서 하이드레이션 뒤 IntersectionObserver에서만 `play()`를 부른다. `autoPlay` 속성을 다시 넣지 않는다.
11. **지연 포스터와 전체 페이지 캡처**: 섹션을 먼저 지나가지 않으면 빈 시트로 찍힌다(테스트 8).
12. **Node 경고**: 스크립트가 `.ts`를 import하면 `MODULE_TYPELESS_PACKAGE_JSON` 경고가 나온다(`npm test`와 같음). `package.json`에 `"type":"module"`을 넣지 않는다. Next·ESLint 설정을 바꾸게 된다.
13. **체험 결과 고정**: `vault-match.ts`의 `TALENT_GROUPS`나 목데이터 공고가 바뀌면 단위 테스트가 먼저 실패한다. 그때 테스트, 문서, 브라우저 테스트의 숫자를 함께 고친다.
14. **포스터 전환**: 포스터는 마지막 장면이다. 자동 재생이 시작되면 첫 장면으로 넘어가는데, 이것은 의도한 동작이다. 동작 줄이기 사용자에게 가장 많은 정보를 보여 주기 위해서다.
15. **ESLint React Compiler 규칙**
    - 효과 본문에서 setState를 바로 부르지 않는다. IntersectionObserver 콜백과 이벤트 핸들러에서만 부른다.
    - 렌더 중에 ref를 읽지 않는다.
    - 컴포넌트 안에 컴포넌트를 정의하지 않는다(섹션·요점은 JSX로 직접 쓴다).
16. **CSP**: `media-src`가 없어 `default-src 'self'`를 따르므로 같은 출처 영상은 허용된다. 녹화할 때만 `bypassCSP: true`를 쓴다(덧그림 주입).

### Critical Files for Implementation
- /home/claude/intro/apps/web/src/app/page.tsx
- /home/claude/intro/apps/web/src/components/landing/writing-preview.tsx (→ new feature-video.tsx)
- /home/claude/intro/apps/web/scripts/record-landing-media.mjs (new, with scripts/lib/reel.mjs)
- /home/claude/intro/apps/web/src/app/landing.css (+ new landing-features.css)
- /home/claude/intro/apps/web/src/components/vault/match-summary.tsx and /home/claude/intro/apps/web/src/lib/vault-match.ts (reused by new match-demo.tsx / lib/landing-demo.ts)