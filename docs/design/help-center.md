# E. 고객센터(FAQ 게시판 · 검색 · 문의 작성) 설계

브랜치는 `feature/help-center`이고 main `aa8dd67`에서 분기합니다. 커밋 메시지는 영어로 쓰고, 세션 attribution 줄을 붙입니다. F(`feature/landing-showcase`)는 이 브랜치 위에서 작업하므로, 랜딩에서는 푸터의 링크와 주소만 바꿉니다(3.1).

---

## 1. 현재 상태 (main aa8dd67, 코드로 확인)

**웹**
- `/guide`(`src/app/(app)/guide/page.tsx`)는 서버 컴포넌트이고 문구는 한국어만 있습니다. 구성은 다음과 같습니다.
  - `steps` 4단계
  - FAQ 3개(`questions`, `<details id="supported|edit|storage">`)
  - `<section id="faq">` 안의 `mailto:` 한 줄(`CONTACT`)
- 문의 주소 `b01038674869@gmail.com`가 세 곳에 따로 적혀 있습니다.
  - `guide/page.tsx`
  - `src/app/page.tsx`의 `CONTACT`(푸터 `<address>`)
  - `components/policy-page.tsx` "운영 문의"
- `/guide#faq`로 들어오는 링크는 랜딩 푸터(`app/page.tsx` 63행) 하나뿐입니다. 확장(`apps/browser-extension`), `public/`, 테스트 어디에도 `/guide#faq`나 옛 질문 앵커를 가리키는 링크가 없습니다.
- 사이드바 `NAV`(`components/app-sidebar.tsx`) 순서는 이력서 → `applicationLinks` 4개 → 사용 가이드 → 시스템 설정 → 보안 센터입니다.
- `useSession()`의 상태는 `loading`/`unavailable`/`anonymous`/`authenticated`입니다.
- `lib/api.ts`의 `api()`는 OK가 아닌 응답이면 HTML 응답이어도 status를 담은 `ApiError`를 던집니다. 네트워크 실패나 JSON 파싱 실패는 `ApiError`가 아닙니다.
- Vercel 미리보기(`STATIC_EXPORT=1`)에는 API와 `redirects()`가 없습니다. 그래서 세션 상태가 `unavailable`이 됩니다.
- 보안 센터(`settings/security/page.tsx`)는 목데이터 화면입니다.
  - "전체 내보내기" 버튼은 연결돼 있지 않습니다. API(`POST /api/v1/me/export`)만 있습니다.
  - "운영자도 열 수 없게" 카드는 "관리자 화면에는 본문이 없어요"라고 말합니다.
- Playwright 테스트는 CI에서 돌지 않습니다. CI의 web 잡은 lint, `npm test`, build만 실행합니다.

**API**
- 소유 테이블의 구성:
  - 모델: `common.models.OwnedModel`(UUIDv7, owner FK CASCADE)
  - RLS: `security.rls.enable_owner_rls`(ENABLE, FORCE, `owner_isolation`)
  - 앱 역할: `intro_app`, NOSUPERUSER·NOBYPASSRLS(`infra/postgres/init.sql`). CI도 이 역할로 PostgreSQL에서 pytest를 한 번 더 돌립니다.
- `app.user_id`를 설정하는 곳은 Ninja의 `OwnerSessionAuth`와 `owner_scope()` 두 곳뿐입니다.
- **Django 관리자 요청은 이 경로를 지나지 않습니다.** 그래서 PostgreSQL에서는 관리자 화면에 RLS 테이블의 행이 하나도 보이지 않습니다.
- 관리자에 등록된 모델은 `UserAdmin`(메타데이터)과 읽기 전용 `AuditEventAdmin`뿐입니다.
- 재사용할 것:
  - 감사 기록: `audit.service.record()`(meta에 본문 금지)
  - 레이트 리밋: `common.ratelimit.hit()`
  - 계정: `accounts.api.export_my_data`, `delete_account`(재인증, `user.delete()` CASCADE)
  - 메일: `MAILERS["default"]`(기본 console 백엔드), `DEFAULT_FROM_EMAIL`
  - 요청 단위 트랜잭션: `ATOMIC_REQUESTS=True`

## 2. 목표와 범위

**만든다**
1. 워크스페이스 안에 고객센터 `/help`를 만듭니다. 화면 순서는 FAQ 게시판(분류 칩, 검색, 강조, `#faq-<id>` 딥링크) → 문의 작성 → 내 문의입니다.
2. 문의를 보내는 길은 하나의 폼에 두 가지입니다.
   - 로그인했고 API가 있으면 서버(`support.Inquiry`)로 접수합니다. "내 문의"에서 상태와 답변을 보고, 문의를 지울 수 있습니다.
   - 로그아웃 상태, API가 없을 때, 서버 전송에 실패했을 때는 `mailto:` 링크로 보냅니다. 주소 복사와 제목·내용 복사도 함께 둡니다.
3. 운영자는 Django 관리자에서 문의를 읽고 답합니다. 운영자 전용 RLS 정책을 두고, 열람과 답변은 감사 기록에 남깁니다.
4. `/guide`는 단계 설명만 남기고, FAQ 자리에 고객센터 안내를 둡니다. 사이드바, 랜딩 푸터, 방침 화면에서 고객센터로 연결합니다.
5. 처리방침, 이용약관, 보안 센터 문구, docs/01·02·04, ADR-0008을 실제 동작에 맞춥니다.

**하지 않는다**
- 첨부 파일
- 로그아웃 상태의 서버 접수(스팸·캡차 대책이 필요)
- 문의 수정, 대화형 스레드(추가 질문은 새 문의로 받음)
- 답변 알림(메일·푸시), Next 안의 운영자 화면
- 관리자 문의 검색, FAQ CMS(데이터는 코드에 둠), `?q=` URL 검색어
- 서비스 키 암호화(4.3)

## 3. 화면 설계

공통 규칙:
- 새 워크스페이스 문구는 모두 `useCopy()`의 `t(ko, en)`로 씁니다.
- 색은 기존 토큰만 씁니다. 초록 `grid` 계열과 `mark`(형광펜) 색은 쓰지 않습니다.
- 성공 문구는 `.job-result`, 오류는 `role="alert"`와 `.conversion-problem`을 씁니다.

### 3.1 경로·메뉴·기존 링크
- 경로는 `/help`이고 이름은 "고객센터"/"Help center"입니다. API 경로 `/api/v1/support`와 헷갈리지 않도록 `/support`는 쓰지 않습니다.
- 사이드바 `NAV`에서 "사용 가이드" 바로 뒤에 `{ href: "/help", label: "고객센터", en: "Help center", icon: LifeBuoy }`를 넣습니다. 아이콘은 lucide-react에 있는 것을 확인했습니다. 활성 판정은 기존 규칙을 그대로 씁니다.
- 랜딩(`src/app/page.tsx`)
  - `const CONTACT`를 지우고 `import { SUPPORT_EMAIL } from "@/lib/help-mail"`을 넣습니다.
  - 푸터 `<nav aria-label="푸터 메뉴">`의 링크는 다음 순서입니다.
    1. `사용 가이드`(/guide)
    2. `글자수 체험`(#rules)
    3. **`<Link href="/help">고객센터</Link>`**
    4. `시스템 설정`
  - `<address>`는 `서비스 문의 및 지원 양식 제안` + `mailto:${SUPPORT_EMAIL}` 그대로 둡니다. 랜딩의 다른 부분은 건드리지 않습니다.
- `/guide`
  - 지울 것: `questions`, FAQ `<details>`, `CONTACT`, `ChevronDown` import
  - `<section id="faq" aria-labelledby="faq-title">` 자리에 안내 카드를 둡니다.
    - 클래스: `scroll-mt-20 rounded-sheet border border-rule bg-sheet p-5`
    - h2: `자주 묻는 질문은 고객센터에서`
    - p(`mt-2 leading-7 text-ink-soft`): `지원 범위, 저장 위치, 일본 채용, 계정과 탈퇴에 관한 질문을 고객센터에 모았어요. 검색해서 찾고, 답이 없으면 그 자리에서 문의를 남길 수 있어요.`
    - 링크 두 개(`text-action inline-flex min-h-11 items-center px-1 font-semibold`): `자주 묻는 질문 보기`(`/help#faq`), `문의하기`(`/help#inquiry`)
  - **옛 주소 처리**: `/guide#faq`는 이 카드에 도착합니다. JS가 필요 없고 정적 미리보기에서도 동작하므로 자동 이동은 넣지 않습니다. 옛 질문 앵커는 들어오는 링크가 없어 따로 처리하지 않습니다. 대신 같은 id를 `#faq-supported`, `#faq-edit`, `#faq-storage`로 유지합니다.
- `policy-page.tsx` "운영 문의": 주소를 `SUPPORT_EMAIL`로 바꾸고, ` · ` 다음에 링크를 덧붙입니다. 링크는 `<Link href="/help#inquiry" className="text-action">{t("고객센터에서 문의하기","Contact us in the help center")}</Link>`입니다.
- 보안 센터 `PROTECTIONS` 3번째 카드 body를 다음으로 바꿉니다: `관리자 화면에는 이력서·경험·자소서 본문이 없어요. 운영자는 계정 상태와 내가 고객센터로 보낸 문의만 볼 수 있고, 문의를 열거나 답할 때마다 기록이 남아요.`

### 3.2 /help 구성
```
work-heading  고객센터 | 설명 | [바로 문의하기 → #inquiry]
section#faq          자주 묻는 질문
  [🔍 질문 검색                                     ]
  (전체 23)(시작하기 3)(이력서·저장 3)(채용 사이트 자동 작성 6)(일본 채용 2)…   aria-pressed
  질문 23개                                                         role=status
  li#faq-<id> > details > summary: 질문 …  [분류]  ⌄  / 답 + 링크
section#inquiry      문의하기   (모드 안내 → 분류·제목·내용 → 안내 → 보내기 또는 메일)
section#my-inquiries 내 문의     (authenticated일 때만)
```
- `page.tsx`는 `export const metadata = { title: "고객센터" }`를 두고 `<HelpCenter />`만 그립니다.
- `HelpCenter`는 `<div className="workspace-page help-page" lang={t("ko","en")}>` 안에 다음을 그립니다.
  - `<header className="work-heading">`
    - h1: `고객센터`/`Help center`
    - p: `자주 묻는 질문에서 먼저 찾아보고, 해결되지 않으면 문의를 남겨 주세요.` / `Search the FAQ first. If it doesn't answer your question, send us a message.`
    - 링크: `<a href="#inquiry" className="text-action">바로 문의하기 / Contact us</a>`
  - `FaqBoard`, `InquiryForm`, `MyInquiries`(로그인했을 때만)

### 3.3 FAQ 보드 (`components/help/faq-board.tsx`, props `{ onAsk(query, category) }`)

**상태와 파생값**
- 상태: `query`(string), `category`(`"all"|FaqCategoryId`), `toggled`(`Record<string, boolean>`)
- `lang = useDisplayPreference("english") ? "en" : "ko"`
- `const s = searchFaq(FAQ, query, category, lang)`
- `target = faqIdFromHash(useLocationHash(), FAQ)`

**해시 읽기**
- `useLocationHash`는 `useSyncExternalStore`로 만듭니다(`components/help/use-location-hash.ts`). 이벤트는 `hashchange`를 구독하고, 서버 스냅샷은 `""`입니다.
- `useState` 초기화나 effect 안의 setState로 해시를 읽지 않습니다. 하이드레이션 불일치와 lint 오류가 나기 때문입니다.

**항목 열림**
- 열림 여부: `open = toggled[id] ?? (id === target || (s.tokens.length > 0 && s.results.length <= 3))`
- `<details open={open} onToggle={e => { const v = e.currentTarget.open; if (v !== open) setToggled(p => ({...p, [id]: v})); }}>`
- 검색 입력과 칩 클릭 핸들러에서는 `setToggled({})`로 펼침 기억을 비웁니다.

**마크업**
- 검색: `<label htmlFor="faq-search" className="sr-only">질문 검색/Search questions</label>`, `Search` 아이콘, `<input type="search" id="faq-search" maxLength={100} autoComplete="off" enterKeyHint="search">`
  - placeholder: `예: 첨부 파일, 일본어, 탈퇴` / `e.g. attachments, Japanese, delete account`
- 칩: `<div role="group" aria-label="분류/Categories" className="help-chips">`
  - `전체/All`과 7개 분류 버튼을 둡니다. 각 버튼은 `aria-pressed`를 갖고, 라벨 뒤에 `<small>{s.counts[id]}</small>`를 붙입니다.
- 상태 줄 `<p role="status" className="help-status">`
  - 검색어 없음: `질문 {n}개` / `{n} questions`
  - 검색어 있음: `‘{q}’ 검색 결과 {n}개` / `{n} results for “{q}”`. 여기서 `q = query.trim()`입니다.
- 목록: `<ul className="faq-list">`, 각 항목은 `<li id={"faq-"+id} className="faq-entry">` 안에 다음을 둡니다.
  - `<details className="faq-item">`
  - `<summary className="disclosure-trigger faq-question">`: 질문(`<Highlighted>`), 분류 라벨 `<small>`(category가 `"all"`일 때만), `<ChevronDown className="dropdown-chevron" aria-hidden/>`
  - `<div className="faq-answer">`: `<p><Highlighted/></p>` + 링크들(`<Link className="text-action">`)
- `Highlighted`는 파일 최상위 컴포넌트입니다. `highlightSegments`의 조각을 `<mark className="help-hit">`와 텍스트로 그립니다. `dangerouslySetInnerHTML`은 쓰지 않습니다.

**빈 결과**
- 현재 분류에는 0개, 전체에는 m개일 때(`.help-empty`)
  - 문구: `이 분류에는 맞는 질문이 없어요. 전체에서 {m}개를 찾았어요.` / `No matches in this category. {m} found in All.`
  - 버튼: `전체에서 보기` / `Show all results` → category를 `"all"`로 바꿉니다.
- 전체에도 0개일 때
  - 문구: `‘{q}’에 맞는 질문을 찾지 못했어요.` / `No questions match “{q}”.`
  - 보조 문구: `다른 낱말로 찾아보거나 문의를 남겨 주세요.` / `Try other words, or send us a message.`
  - 버튼 `문의하기`/`Ask us`(`action-solid`) → `onAsk(query, category)`
  - 버튼 `검색어 지우기`/`Clear search`(`text-action`)

`:target`인 항목은 `.faq-entry:target .faq-question{color:accent}`로 표시합니다.

### 3.4 FAQ 내용 (`src/lib/help-faq.ts`, 배열 순서 = 화면 순서, 23개)

분류(`FAQ_CATEGORIES`):

| id | 한국어 | English |
|---|---|---|
| `start` | 시작하기 | Getting started |
| `resume` | 이력서·저장 | Résumé & saving |
| `autofill` | 채용 사이트 자동 작성 | Filling job sites |
| `japan` | 일본 채용 | Applying in Japan |
| `ai` | 지원 현황·AI | Overview & AI |
| `library` | 경험 보관함 | Experience library |
| `account` | 계정·보안·탈퇴 | Account & security |

문의 전용 분류로 `other` 기타·제안 / Other & suggestions를 둡니다.

**영어 답 작성 규칙**: 한국어 답의 사실을 더하거나 빼지 않고 영어로 옮깁니다. 용어는 다음을 씁니다.

| 한국어 | English |
|---|---|
| 이력서 | résumé |
| 내 이력서 | My résumé |
| 일본어판 | Japanese version |
| 경험 보관함 | experience library |
| 공고별 이력서 | résumés by posting |
| 채용 양식에 작성 | Fill an application |
| 지원 현황 | Overview |
| 공고 가져오기 | Import posting |
| 연결 확장 | the Chrome extension |
| 처음 연결하는 방법 | How to connect a site |
| 계정에 올리기 | Upload to account |
| 계정에 저장 | Save to account |
| 패스키 | passkey |
| 복구 코드 | recovery code |
| 운영자 | the operator |
| 보안 감사 기록 | security audit record |
| 내 문의 | My inquiries |
| 고객센터 | help center |

`keywords`는 화면에 보이지 않는 검색어입니다.

**start (3개)**
1. **`what`**
   - 질문: intro는 어떤 서비스인가요? / What is intro?
   - 답: 이력서를 한 번 정리해 두면, PC Chrome 연결 확장으로 연결한 채용 사이트 지원서의 빈칸에 맞는 내용을 채워 주는 작성 도구예요. 일본 채용용 일본어판, 경험 보관함, 사이트별 글자수 확인도 함께 쓸 수 있어요. 제출은 항상 채용 사이트에서 직접 해요.
   - keywords: 소개, 서비스, 기능, about
   - 링크: `/guide` 사용 가이드 보기 / Open the user guide
2. **`no-account`**
   - 질문: 회원가입 없이도 쓸 수 있나요? / Can I use intro without an account?
   - 답: 네. 로그인하지 않아도 이력서·경험 보관함·설정을 이 브라우저에 저장하며 쓸 수 있어요. 로그인하면 이력서와 보관함을 계정에 암호화해 저장해 다른 기기에서 이어 쓸 수 있고, AI 기능과 ‘내 문의’도 쓸 수 있어요.
   - keywords: 회원가입, 비회원, sign up
   - 링크: `/auth/signup` 회원가입 / Create an account
3. **`devices`**
   - 질문: 휴대폰에서도 쓸 수 있나요? / Does it work on my phone?
   - 답: 이력서 작성과 지원 현황 확인은 휴대폰 브라우저에서도 돼요. 채용 사이트 빈칸 자동 작성은 PC Chrome에 연결 확장을 설치해야 해서 PC에서만 할 수 있어요.
   - keywords: 모바일, 아이폰, 안드로이드, mobile

**resume (3개)**

4. **`storage`**
   - 질문: 내 이력서는 어디에 저장되나요? / Where is my résumé saved?
   - 답: 로그인하지 않으면 이 브라우저에만 저장돼요. 로그인하면 계정(서버)에 회원마다 다른 키로 암호화해 저장하고, 운영자 화면에는 내용이 나타나지 않아요. 로그인한 동안 쓴 이력서는 이 브라우저에 따로 남기지 않아 로그아웃하면 보이지 않아요.
   - keywords: 저장 위치, 암호화, 서버, 브라우저
   - 링크: `/settings/privacy` 저장하는 항목 자세히 보기 / See what we store
5. **`attachments`**
   - 질문: 첨부 파일도 계정에 저장되나요? / Are attachments saved to my account?
   - 답: 아니요. 경험별 첨부 파일은 로그인 여부와 관계없이 이 브라우저에만 저장되고 서버로 보내지 않아요. 다른 기기에서는 보이지 않으니 원본은 따로 보관하고, 채용 사이트에 올릴 파일은 직접 선택하세요.
   - keywords: 첨부, 파일, 포트폴리오, PDF, 업로드, attachment
6. **`move-local`**
   - 질문: 로그인 전에 쓴 내용을 계정으로 옮길 수 있나요? / Can I move what I wrote before signing in to my account?
   - 답: 네. 로그인한 뒤 내 이력서 화면의 ‘계정에 올리기’, 경험 보관함의 ‘계정에 저장’을 누르면 옮겨요. 누르기 전에는 올리지 않고, 옮긴 뒤에는 이 브라우저의 사본을 지워요.
   - keywords: 옮기기, 사본, 동기화, sync
   - 링크: `/dashboard` 내 이력서로 가기 / Go to My résumé

**autofill (6개)**

7. **`supported`**
   - 질문: 어떤 채용 양식에서 자동 작성할 수 있나요? / Which application forms can be filled automatically?
   - 답: PC Chrome(106 이상)에 연결 확장을 설치하면 이름·학교·회사·담당 업무처럼 이름표가 있는 일반 글 입력칸을 채울 수 있어요. 선택 상자·체크박스, 사이트 전용 편집기, 파일 첨부, 다른 프레임 안의 양식은 직접 작성해야 해요. 지원이 필요한 양식은 문의로 알려 주세요.
   - keywords: 지원 범위, 크롬, Chrome, 확장, 양식, 입력칸
8. **`install`**
   - 질문: 연결 확장은 어떻게 설치하고 연결하나요? / How do I install and connect the extension?
   - 답: 채용 사이트 화면의 ‘처음 연결하는 방법’에서 확장 파일을 내려받아 압축을 풀고, Chrome 확장 프로그램 화면에서 개발자 모드를 켠 뒤 그 폴더를 로드하세요. 그다음 Intro 탭에서 확장 아이콘을 누르고, 채용 사이트의 지원서 작성 화면에서 한 번 더 누르면 연결돼요.
   - keywords: 설치, 확장 프로그램, 개발자 모드, zip, extension
   - 링크: `/job-sites` 채용 사이트 열기 / Open Job sites
9. **`edit`**
   - 질문: 이미 작성한 지원서 내용도 바꿀 수 있나요? / Can it change answers I already wrote?
   - 답: 자동 작성은 빈칸만 채워요. 이미 내용이 있는 칸은 ‘채용 양식에 작성’의 문항별 검토에서 기존 내용과 제안을 함께 보고 바꿀 항목만 골라 반영하세요. 검토하는 동안 사이트에서 다시 고친 칸은 건너뛰어요.
   - keywords: 수정, 덮어쓰기, 기존 답변, 검토
   - 링크: `/apply-assist` 채용 양식에 작성 열기 / Open Fill an application
10. **`submit`**
    - 질문: 자동 작성하면 바로 제출되나요? / Does autofill submit my application?
    - 답: 아니요. Intro와 연결 확장은 제출 버튼을 누르지 않아요. 채워진 내용과 회사명·분량을 채용 사이트에서 확인한 뒤 직접 제출하세요. 사이트가 입력 중인 내용을 자체적으로 임시 저장할 수는 있어요.
    - keywords: 제출, 지원 완료, 임시 저장
11. **`password`**
    - 질문: 채용 사이트 비밀번호를 Intro에 알려 줘야 하나요? / Do I need to give intro my job-site password?
    - 답: 아니요. Intro는 다른 사이트의 비밀번호를 받지도 저장하지도 않아요. 채용 사이트에는 직접 로그인하고, 연결 확장은 내가 아이콘을 누른 탭에서만 동작해요. 비밀번호 칸이 있는 양식은 읽거나 채우지 않아요.
    - keywords: 비밀번호, 로그인 정보, 보안, password
12. **`char-count`**
    - 질문: 사이트마다 글자수가 다르게 나와요. / Why do character counts differ between sites?
    - 답: 채용 사이트마다 공백·줄바꿈·한글을 세는 방식(공백 포함/제외, 줄바꿈 1자/2자, 바이트)이 달라요. 공고 가져오기의 ‘이 사이트가 글자수를 어떻게 세는지 맞춰 보기’에 시험 문장을 넣고 사이트가 보여 준 숫자를 적으면 어떤 규칙인지 찾아 줘요.
    - keywords: 글자수, 바이트, 줄바꿈, 공백, 분량
    - 링크: `/postings/new` 공고 가져오기 열기 / Open Import posting

**japan (2개)**

13. **`japan-sites`**
    - 질문: 일본 채용 사이트에도 쓸 수 있나요? / Can I use it on Japanese job sites?
    - 답: 네. 마이나비·KOREC·리쿠나비·마이나비 전직·doda 지원서를 연결할 수 있어요. 일본 공고에서 작성하면 일본어판으로 쓸지 한국어 원본으로 쓸지 고르고, 일본어판이 없거나 원문이 바뀐 항목은 AI가 먼저 옮긴 뒤 작성해요(로그인 필요).
    - keywords: 일본, 마이나비, KOREC, 리쿠나비, doda, ES, エントリーシート
    - 링크: `/job-sites` 채용 사이트 열기 / Open Job sites
14. **`translation`**
    - 질문: 일본어판은 어떻게 만드나요? / How is the Japanese version made?
    - 답: 내 이력서의 일본어판 화면에서 한국어 원문 옆에 직접 쓰거나, 로그인한 뒤 AI 일본어 변환을 요청할 수 있어요. AI에는 이름·연락처·주소 같은 인적 사항을 가린 채 보내고 인적 사항 칸은 원본 값을 써요. 이름 읽기(フリガナ)는 이 기기에서 제안하고, 원문이 바뀐 항목은 표시해 줘요. 로그인하지 않으면 일본어판도 이 브라우저에 저장돼요. 제출 전에 꼭 확인하세요.
    - keywords: 일본어, 번역, 변환, 후리가나, フリガナ, 가타카나
    - 링크: `/dashboard?view=ja` 일본어판 열기 / Open the Japanese version

**ai (2개)**

15. **`ai-login`**
    - 질문: AI 기능은 로그인해야 쓸 수 있나요? / Do AI features require signing in?
    - 답: 네. AI 일본어 변환, 지원 현황의 AI 피드백, 경험 보관함의 AI 추천은 로그인한 계정에서 시간당 정해진 횟수까지 쓸 수 있어요. 덜 쓴 부분 점검과 공고별 바로 비교는 AI 없이 동작해서 로그인하지 않아도 돼요.
    - keywords: AI, 횟수, 한도, 피드백, 추천
16. **`ai-data`**
    - 질문: AI에는 내 글이 어떻게 전달되나요? / What does the AI receive?
    - 답: 내가 요청한 글만 서버를 거쳐 AI 제공자에게 보내요. 이름·이메일·전화번호 같은 인적 사항은 자리표시로 가린 채 보내고 결과에서 되돌려요. 서버는 보낸 글과 피드백·추천 결과를 저장하지 않고, 보안 감사 기록에는 시각과 글자 수 같은 숫자만 남겨요. AI 피드백은 이 탭 화면에만 보이고 새로 고치면 사라져요.
    - keywords: 개인정보, 마스킹, 학습, privacy
    - 링크: `/settings/privacy` 개인정보처리방침 / Privacy policy

**library (3개)**

17. **`library`**
    - 질문: 경험 보관함은 무엇에 쓰나요? / What is the experience library for?
    - 답: 기술 스택·강점·활동(동아리·대외활동·수상·자격증 등)을 직접 추가하고 이력서의 경력·프로젝트와 함께 모아 봐요. 항목을 골라 공고의 필수·우대 기술과 인재상에 맞는지 바로 비교하고, 공고별 이력서로 넣을 항목과 순서를 정할 수 있어요. 기본 이력서는 바뀌지 않아요.
    - keywords: 보관함, 기술 스택, 강점, 활동, 자격증
    - 링크: `/vault` 경험 보관함 열기 / Open the library
18. **`recommend`**
    - 질문: AI 추천을 받으면 무엇이 전송되나요? / What is sent when I ask for AI recommendations?
    - 답: 요청할 때마다 동의 창을 띄우고, 고른 항목(1~20개)의 제목·내용·기간·태그와 공고의 회사·직무·인재상·기술·문항만 보내요. 링크와 첨부 파일은 보내지 않아요. 추천은 참고용이고, 추천 순서는 공고별 이력서에 적용할 때만 저장돼요.
    - keywords: 추천, 동의, 전송
19. **`variant-autofill`**
    - 질문: 공고별 이력서로 자동 작성할 수 있나요? / Can autofill use a résumé tailored to a posting?
    - 답: 아직은 아니에요. 채용 사이트 자동 작성은 기본 이력서를 써요. 공고별 이력서는 미리 보기와 텍스트 복사로 지원서에 붙여 넣을 수 있어요.
    - keywords: 맞춤 이력서, 복사

**account (4개)**

20. **`sign-in`**
    - 질문: 비밀번호 없이 어떻게 로그인하나요? / How do I sign in without a password?
    - 답: 이메일로 받은 확인 코드나 패스키(지문·얼굴)로 로그인해요. 로그인 화면에 버튼이 보이면 카카오·네이버·Google 계정도 쓸 수 있어요. 패스키를 등록한 계정은 이메일 코드로 로그인할 때 패스키나 복구 코드로 한 번 더 확인해요.
    - keywords: 로그인, 패스키, 카카오, 네이버, 구글, 복구 코드
    - 링크: `/auth/login` 로그인 / Sign in
21. **`operator`**
    - 질문: 운영자가 내 이력서를 볼 수 있나요? / Can the operator see my résumé?
    - 답: 아니요. 이력서·경험 보관함·공고별 이력서는 회원마다 다른 키로 암호화해 저장하고 관리자 화면에 내용이 나타나지 않아요. 운영자가 읽는 것은 내가 고객센터로 보낸 문의뿐이며, 문의를 열거나 답할 때마다 보안 감사 기록에 남아요.
    - keywords: 운영자, 관리자, 열람
22. **`delete`**
    - 질문: 탈퇴하면 내 데이터는 어떻게 되나요? / What happens to my data if I delete my account?
    - 답: 계정 화면에서 본인 확인을 거쳐 탈퇴할 수 있어요. 계정과 로그인 정보, 서버에 저장한 이력서·보관함·문의를 바로 지우고, 암호화에 쓰던 내 키를 먼저 파기해 이력서와 보관함은 백업에서도 되살릴 수 없게 해요. 이 브라우저의 이력서·첨부 파일·설정도 함께 지울 수 있어요. 채용 사이트에 이미 입력한 내용은 그 사이트에서 지워야 해요.
    - keywords: 탈퇴, 삭제, 파기, 계정 삭제
    - 링크: `/settings/account` 계정 열기 / Open Account
23. **`inquiry`**
    - 질문: 보낸 문의와 답변은 어디서 보나요? / Where can I see my inquiries and replies?
    - 답: 로그인한 상태에서 보낸 문의는 이 화면 아래 ‘내 문의’에서 접수 상태와 운영자 답변을 볼 수 있고, 직접 지울 수도 있어요. 로그인하지 않았거나 서버에 연결할 수 없을 때는 메일 앱으로 보내게 되고, 답장은 보낸 메일 주소로 받아요.
    - keywords: 문의, 답변, 고객센터, 메일

### 3.5 문의 작성 (`components/help/inquiry-form.tsx`)

**상태와 props**
- `draft`는 `HelpCenter`의 `useState<InquiryDraft>(EMPTY_DRAFT)`이고 props로 내려 줍니다.
- FAQ의 `onAsk(query, category)` 동작:
  - `category`: 비어 있을 때만 FAQ에서 고른 분류(`"all"`이면 빈값)를 넣습니다.
  - `subject`: 비어 있을 때만 `query.trim()`의 앞 100자를 넣습니다.
  - 그다음 `requestAnimationFrame(() => document.getElementById("inquiry-subject")?.focus())`을 부릅니다.
- 폼 로컬 상태:
  - `attempted`(boolean). 오류는 `attempted ? validateDraft(draft) : {}`로 파생합니다.
  - `phase`: `idle | sending | sent | failed(reason)`. `failed`일 때 이유는 `login | busy | invalid | unavailable`입니다.

**모드**

`mode = authenticated ? "server" : loading ? "pending" : "mail"`

| 모드 | 안내 문구 |
|---|---|
| pending | `로그인 상태를 확인하고 있어요.` / `Checking whether you're signed in.` |
| server | `로그인한 계정({email})으로 보내요. 답변은 아래 ‘내 문의’에서 볼 수 있어요.` / `Sent from your account ({email}). Replies appear under “My inquiries” below.` |
| mail(anonymous) | `로그인하지 않았으면 메일 앱으로 보내요. 답장은 보낸 메일 주소로 받아요.` + ` 로그인하면 문의 내역과 답변을 이 화면에서 볼 수 있어요.` + `<Link href={"/auth/login?next="+encodeURIComponent("/help#inquiry")}>로그인</Link>` / EN: `If you're not signed in, your mail app sends the message and we reply to that address.` `Sign in to see your inquiries and replies here.` `Sign in` |
| mail(unavailable) | `지금은 문의 서버에 연결할 수 없어 메일 앱으로 보내요. 답장은 보낸 메일 주소로 받아요.` / `The help server is unreachable, so your mail app sends the message. We reply to that address.` |

**필드** — `<form className="sheet inquiry-form" noValidate>`
- 각 필드는 `div.resume-field`로 감쌉니다. label은 `htmlFor`로 연결합니다. 이름표 안에 카운터를 넣지 않아 접근 가능한 이름이 "제목", "내용" 그대로 되게 합니다.
- 분류
  - `<span id="inquiry-category-label">분류/Category</span>` + `<Dropdown id="inquiry-category" …>`
  - 옵션: `{value:"", label:"분류를 고르세요"/"Choose a category"}`와 `INQUIRY_CATEGORIES` 8개
  - 오류가 있으면 `descriptionId`를 오류 id로 줍니다.
- 제목: `<input id="inquiry-subject" maxLength={100}>`, 카운터 `<small>{n}/100</small>`
- 내용: `<textarea id="inquiry-body" rows={8} maxLength={3000}>`
  - 힌트: `어떤 화면에서 무엇을 하다가 생긴 일인지 적어 주세요. 이력서 내용, 주민등록번호, 다른 사이트 비밀번호 같은 개인정보는 적지 마세요.` / `Tell us which screen you were on and what you were doing. Don't include résumé text, ID numbers or passwords for other sites.`
  - 카운터: `{n}/3,000`. n은 코드 포인트 수입니다.
- 입력칸에는 `aria-invalid`를 주고, `aria-describedby`에 힌트·카운터·오류 id를 담습니다.

**오류 문구** (`<small className="field-hint" data-invalid>`)

| 필드·종류 | 한국어 | English |
|---|---|---|
| category.required | 분류를 골라 주세요. | Choose a category. |
| subject.required | 제목을 적어 주세요. | Enter a subject. |
| subject.long | 제목은 100자까지 쓸 수 있어요. | Keep the subject within 100 characters. |
| body.required | 내용을 적어 주세요. | Enter a message. |
| body.short | 내용을 10자 이상 적어 주세요. | Write at least 10 characters. |
| body.long | 내용은 3,000자까지 쓸 수 있어요. | Keep the message within 3,000 characters. |

**동의 안내 줄** (`p.field-hint`)
- server: `보낸 분류·제목·내용은 계정과 함께 서버에 저장되고, 답변을 위해 운영자가 계정 이메일과 함께 읽어요. ‘내 문의’에서 지우거나 탈퇴하면 바로 지워요.` + `<Link href="/settings/privacy">개인정보처리방침</Link>`
  - EN: `The category, subject and message are stored on our server with your account; the operator reads them with your account email to reply. They're deleted when you remove them under “My inquiries” or delete your account.` + `Privacy policy`
- mail: `메일로 보내면 보낸 주소와 내용이 사용하는 메일 서비스를 거쳐 운영자에게 전달되고, intro 서버에는 저장하지 않아요.`
  - EN: `When you send by email, your address and message reach the operator through your mail service; nothing is stored on the intro server.`

**보내기**
- `onSubmit`은 항상 `preventDefault()`를 부릅니다.
- 유효하지 않으면 `attempted=true`로 바꾸고, 처음 오류가 난 필드 id(`inquiry-category`/`inquiry-subject`/`inquiry-body`)에 포커스를 줍니다.
- server 모드에서는 `action-solid` 버튼을 씁니다. 문구는 `문의 보내기`/`Send`이고, 보내는 중에는 비활성으로 `보내는 중…`/`Sending…`을 보입니다.
  - 보내는 값: `createInquiry({...cleanDraft(draft), lang})`
  - 성공하면 다음을 차례로 합니다.
    1. `onCreated(item)`
    2. 초안을 `EMPTY_DRAFT`로 되돌리고 `attempted`를 false로
    3. 성공 문구 `<p role="status" className="job-result">문의를 접수했어요. 답변이 달리면 아래 ‘내 문의’에 표시돼요.</p>` / `We received your message. The reply will appear under “My inquiries” below.`
  - 필드를 고치면 `sent` 상태를 지웁니다.
- pending 모드에서는 비활성 버튼 `확인 중…`/`Checking…`을 보입니다.
- mail 모드에서는 `<MailFallback>`을 그립니다(3.6).

**서버 전송 실패** (`role="alert" className="conversion-problem"`). `invalid`를 뺀 모든 이유에서 아래에 `<MailFallback>`을 이어서 보여 줍니다.

| 이유 | 한국어 | English |
|---|---|---|
| login | 로그인이 만료돼 보내지 못했어요. 다시 로그인하거나 메일로 보내 주세요. + `다시 로그인` 링크 | Your session expired, so it wasn't sent. Sign in again or send it by email. + `Sign in again` |
| busy | 문의를 너무 자주 보냈어요. 잠시 후 다시 보내거나 메일로 보내 주세요. | You've sent too many messages. Try again later or send it by email. |
| invalid | 입력 내용을 확인해 주세요. | Check what you entered. |
| unavailable | 문의 서버에 연결할 수 없어요. 메일로 보내 주세요. | We couldn't reach the help server. Please send it by email. |

### 3.6 메일 보내기 (`components/help/mail-fallback.tsx`, props `{ draft, lang, onInvalid }`)
- 메일 앱 링크: `<a className="action-solid" href={buildMailto(draft, lang).href} onClick>`
  - 내용: `<Mail/>` + `메일 앱으로 보내기` / `Send with your mail app`
  - 클릭할 때 `validateDraft`가 오류를 내면 `preventDefault()` 후 `onInvalid()`를 부릅니다. `onInvalid`는 폼의 "attempted + 첫 오류 포커스"입니다. 유효하면 기본 동작으로 메일 앱이 열립니다.
- 안내 문구는 항상 보입니다: `메일 앱이 열리지 않으면 아래 주소로 보내 주세요.` / `If your mail app doesn't open, send your message to this address.`
- `.mail-address`에는 주소 텍스트와 `Button variant="secondary"` 두 개를 둡니다.
  - `주소 복사`/`Copy address`
  - `제목·내용 복사`/`Copy subject and message`. `copyText` 전체를 복사합니다. 유효하지 않으면 `onInvalid`를 부릅니다.
- `truncated`일 때 안내: `내용이 길어 메일 앱에는 앞부분만 담겨요. ‘제목·내용 복사’로 전체를 붙여 넣어 주세요.` / `This message is long, so the mail link carries only the beginning. Use “Copy subject and message” to paste all of it.`
- 복사 결과(`role="status"`)
  - 주소: `주소를 복사했어요.`/`Address copied.`
  - 제목·내용: `제목과 내용을 복사했어요.`/`Subject and message copied.`
  - 실패: `복사하지 못했어요. 직접 선택해 복사해 주세요.`/`Couldn't copy. Select the text and copy it yourself.`

### 3.7 내 문의 (`components/help/my-inquiries.tsx`, 로그인했을 때만)
- 제목: `<h2 id="my-inquiries-heading" tabIndex={-1}>내 문의/My inquiries ({n})</h2>`
- 상태별 표시

| 상태 | 표시 |
|---|---|
| loading | `불러오는 중…`/`Loading…` (status) |
| error | `문의 내역을 불러오지 못했어요.`/`Couldn't load your inquiries.` + `다시 시도`/`Try again` (alert) |
| empty | `아직 보낸 문의가 없어요.`/`You haven't sent any inquiries yet.` |

- 목록 `<ul className="my-inquiries">`, 각 항목은 `<li><details className="my-inquiry">`입니다.
- summary: `<Chip tone={answered ? "accent" : "plain"}>답변 완료/Answered | 접수/Received</Chip>` + `<strong>{subject}</strong>` + `<small>{분류} · {날짜}</small>` + `dropdown-chevron`
- 펼친 내용
  - `보낸 내용/Your message`와 본문(`.my-inquiry-text`, `pre-wrap`)
  - `보낸 시각 {datetime}`/`Sent {datetime}`
  - 답변 완료면 `.my-inquiry-answer`(`desk` 배경): `운영자 답변 · {datetime}`/`Reply · {datetime}`와 답변 본문
  - 답변 전이면: `답변을 준비하고 있어요. 답변이 달리면 상태가 ‘답변 완료’로 바뀌어요.` / `We're preparing a reply. The status changes to Answered when it's ready.`
- 삭제
  - 버튼: `text-action` `이 문의 삭제`/`Delete this inquiry`
  - 확인: `ConfirmationDialog destructive`
    - title: `문의를 삭제할까요?`/`Delete this inquiry?`
    - description: `삭제하면 나와 운영자 모두 이 문의와 답변을 볼 수 없어요. 되돌릴 수 없어요.` / `Neither you nor the operator will be able to see this inquiry or its reply. This can't be undone.`
    - confirm: `삭제`/`Delete`
    - failureMessage: `삭제하지 못했어요. 다시 시도해 주세요.`/`Couldn't delete it. Try again.`
    - `fallbackFocusId="my-inquiries-heading"`
  - 성공하면 `remove(id)`를 부르고 status `문의를 삭제했어요.`/`Inquiry deleted.`를 보입니다.
- 날짜 표시
  - 날짜: `new Date(iso).toLocaleDateString(t("ko-KR","en-US"), {year:"numeric",month:"short",day:"numeric"})`
  - 시각: `toLocaleString(…, {dateStyle:"medium", timeStyle:"short"})`
  - 이 두 가지는 불러온 뒤에만 그려지므로 하이드레이션에 영향이 없습니다.

### 3.8 스타일·접근성
- `globals.css`에 `/* 고객센터 */` 블록을 추가합니다.
  - 클래스: `help-page`(grid, gap 2.5rem), `help-search`(입력 테두리, `:focus-within` accent), `help-chips`(`.language-switch`처럼 알약 모양, `[aria-pressed=true]`는 `accent-wash`/`#2943a6`), `help-status`, `faq-list`, `faq-entry`(아래 선, `scroll-margin-top:5rem`), `faq-question`, `faq-answer`, `help-hit`(`accent-wash` 배경, `#20367f` 글자), `help-empty`(점선 상자), `inquiry-form`, `mail-fallback`, `mail-address`, `my-inquiries`, `my-inquiry`, `my-inquiry-text`, `my-inquiry-answer`, `my-inquiry-label`
  - `.inquiry-form .resume-field > label`은 `.resume-field > span`과 같은 굵기로 맞춥니다. `.inquiry-form small{display:block}`를 둡니다.
- `ui.tsx`의 `Chip`에 `tone="accent"`(`border-transparent bg-accent-wash text-accent`)를 추가합니다. grid 톤은 쓰지 않습니다.
- 키보드: `details`·`summary`, `aria-pressed` 칩, 라벨이 있는 입력칸, 오류 시 첫 필드로 포커스.
- 스크린 리더: 처음부터 렌더된 `role="status"`에 결과 수, 성공, 복사 결과를 알립니다.
- 색만으로 상태를 전달하지 않습니다. 칩에는 글자가 있습니다.

## 4. 데이터·API 설계

### 4.1 웹 순수 모듈 (`node --test` 대상)

**`src/lib/help-faq.ts`**
- 타입
  - `export type Lang = "ko"|"en"`
  - `export type Copy = readonly [string, string]`
  - `FaqCategoryId`(7개)
  - `FaqEntry = { id; category; q: Copy; a: Copy; keywords?: readonly string[]; links?: readonly {href: string; label: Copy}[] }`
- 상수: `FAQ_CATEGORIES`, `FAQ`(3.4)
- id 규칙은 `/^[a-z0-9-]+$/`입니다.

**`src/lib/help-search.ts`**(타입은 `import type`)
- `normalizeForSearch(text)`: `text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "")`
- `queryTokens(query)`
  - `query.normalize("NFKC").toLowerCase().split(/\s+/u)`로 나눕니다.
  - 빈 조각을 지우고, 조각마다 앞 40 코드 포인트만 남깁니다.
  - 중복을 지우고 최대 8개까지 둡니다.
- `searchFaq(entries, query, category, lang) → { results, counts: Record<FaqCategoryId|"all", number>, tokens }`
  - 비교 대상은 항목마다 표시 언어의 `q`, `a`와 `keywords.join(" ")`를 각각 `normalizeForSearch`한 문자열입니다.
  - 토큰이 없으면 모든 항목이 일치하고 점수는 0입니다.
  - 토큰이 있으면 **모든 토큰**이 셋 중 하나에 들어 있어야 일치합니다(AND).
  - 점수는 토큰마다 질문 3 + 키워드 2 + 답 1입니다.
  - `counts`는 분류 필터 전의 일치 수(전체와 분류별)입니다.
  - `results`는 분류로 거른 뒤 점수 내림차순, 같으면 원래 순서입니다.
- `highlightSegments(text, tokens) → {text, hit}[]`
  1. 원문을 코드 포인트 단위로 돕니다. 조각마다 `NFKC + toLowerCase`를 적용하고, 공백 문자는 건너뜁니다.
  2. 그렇게 만든 압축 문자열의 코드 유닛마다 원문 범위 `[start, end)`를 기록합니다.
  3. 토큰마다 `indexOf`로 겹치지 않게 찾고, 찾은 자리를 원문 범위로 되돌립니다.
  4. 겹치거나 맞닿은 범위는 합칩니다.
  5. 원문을 조각으로 나눕니다. 정규식은 쓰지 않으므로 `(`, `*`도 안전합니다.
- `faqIdFromHash(hash, entries)`: `/^#faq-([a-z0-9-]+)$/`로 읽은 id가 목록에 있으면 그 id, 없으면 `null`입니다.

**`src/lib/help-mail.ts`**
- 상수
  - `SUPPORT_EMAIL`
  - `SUBJECT_MAX=100`, `BODY_MIN=10`, `BODY_MAX=3000`, `MAILTO_MAX=2000`
  - `InquiryCategory = FaqCategoryId | "other"`
  - `INQUIRY_CATEGORIES` = `FAQ_CATEGORIES` + other
  - `InquiryDraft = { category: InquiryCategory|""; subject; body }`, `EMPTY_DRAFT`
- `cleanDraft(d)`: 제목은 `replace(/\s+/gu," ").trim()`, 내용은 `replace(/\r\n?/g,"\n").trim()`
- `validateDraft(d) → Partial<Record<"category"|"subject"|"body", "required"|"short"|"long">>`
  - 정리한 값으로 검사하고, 길이는 코드 포인트로 셉니다.
- `mailSubject(d, lang)`: `[intro 문의] {분류} · {제목}` / `[intro inquiry] {category} · {subject}`. 분류가 비면 `· {분류}` 부분을 뺍니다.
- `mailBody(d, lang, note = "")`: `{내용}{note}\n\n---\n분류: {분류}\nintro 고객센터에서 작성한 메일이에요.`
  - EN: `Category: …`, `Written in the intro help center.`
- `buildMailto(d, lang, max=MAILTO_MAX) → {href, truncated}`
  - `enc(s) = encodeURIComponent(s.toWellFormed().replace(/\r?\n/g, "\r\n"))`
  - `head = "mailto:"+SUPPORT_EMAIL+"?subject="+enc(clip(mailSubject, 80))+"&body="`. `clip`은 80 코드 포인트를 넘으면 79자 + "…"입니다.
  - `head + enc(mailBody)`가 `max` 이하이면 그대로 쓰고, `truncated=false`입니다.
  - 넘치면 내용의 코드 포인트 수 n을 이분 탐색합니다. 조건은 `head + enc(mailBody(앞 n자, note))`가 `max` 이하인 가장 큰 n입니다. 결과는 `truncated=true`입니다.
  - note: `\n\n(내용이 길어 앞부분만 담았어요. intro 고객센터의 ‘제목·내용 복사’로 전체를 붙여 넣어 주세요.)` / `\n\n(This message was too long for a mail link. Paste the full text with “Copy subject and message” in the intro help center.)`
  - 제목을 80자로 자르므로 n=0이면 항상 2,000자 안에 들어갑니다.
- `copyText(d, lang) = mailSubject + "\n\n" + mailBody`. 자르지 않은 전체입니다.

### 4.2 웹 클라이언트
- `src/lib/inquiries.ts`(테스트하지 않음, `api()` 사용)
  - `Inquiry = {id, category, subject, body, lang, status: "open"|"answered", answer, created_at, answered_at: string|null}`
  - `InquiryError extends Error { reason }`. 매개변수 프로퍼티는 쓰지 않습니다.
  - 오류 분류: ApiError 401·403 → `login`, 429 → `busy`, 400·422 → `invalid`, 그 밖의 ApiError와 ApiError가 아닌 오류 → `unavailable`
  - 함수: `createInquiry(input)`(POST `/support/inquiries`), `listInquiries()`(GET), `deleteInquiry(id)`(DELETE `/support/inquiries/${encodeURIComponent(id)}`)
- `components/help/use-inquiries.ts`: `useMyInquiries(userId: string|null)`. effect 안에서 setState를 바로 부르지 않는 방식입니다.
  - 상태: `attempt`(숫자), `loaded: {key, status: "ready"|"error", items}|null`
  - effect는 `userId`가 있을 때 `listInquiries()`를 부르고, `.then`/`.catch` 안에서만 `setLoaded({key: userId+":"+attempt, …})`를 합니다. cleanup에서 `alive=false`로 늦은 응답을 버립니다.
  - 반환값
    - `status`: userId가 없으면 `idle`, `loaded.key`가 현재 키와 같으면 그 status, 아니면 `loading`
    - `items`
    - `retry()`: attempt+1
    - `add(item)`: ready면 맨 앞에 넣고, 아니면 `retry()`
    - `remove(id)`
- `HelpCenter`
  - `userId = session.status==="authenticated" ? session.user.id : null`
  - `onCreated={inquiries.add}`로 연결합니다.
  - React Compiler 규칙에 따라 컴포넌트 안에 컴포넌트를 정의하지 않고, ref·Date를 렌더 중에 읽지 않습니다.

### 4.3 저장 방식 결정: 문의는 봉인하지 않고, 운영자 전용 RLS 경로로 읽는다
- **사용자 DEK로 봉인하고 관리자에서 복호화하는 안은 버립니다.** 관리자 프로세스가 사용자 DEK를 풀게 되는데, 그 키는 이력서도 엽니다. "운영자 화면에 본문 없음"(등급 3) 원칙을 스스로 깨는 선례가 됩니다.
- **서비스 키로 봉인하는 안은 미룹니다.** 같은 서버가 키를 쥐므로 막는 것은 DB 덤프·백업 유출뿐입니다. 행 삭제로 지우는 데이터라 키 파기 이득도 없고, 키 관리와 관리자 검색 불가 비용이 큽니다. 문의에 민감 정보가 많아지면 다시 검토합니다.
- **RLS를 빼는 안**은 "모든 소유 테이블에 RLS(FORCE)"(ADR-0004)를 깨므로 버립니다.
- **BYPASSRLS 관리자 DB 별칭**은 모든 테이블의 RLS를 우회하고 별도 자격 증명이 필요하므로 버립니다.
- **채택안**
  - 평문 컬럼에 저장하고, 데이터 등급은 2(개인)로 둡니다.
  - 앱 경로는 `owner_isolation`으로 막습니다.
  - 운영자 정책을 하나 더 둡니다. `current_setting('app.staff_scope', true) = 'support'`일 때만 **SELECT·UPDATE**를 허용합니다. INSERT와 DELETE는 소유자 정책만 허용합니다.
  - 이 범위는 `InquiryAdmin`이 권한을 확인한 뒤 요청 트랜잭션 안에서만 켭니다(`set_config(...,true)`이고 `ATOMIC_REQUESTS`).
  - 운영자가 문의를 열 때와 답할 때마다 감사 기록을 남깁니다.
  - 목록, `__str__`, 알림 메일에는 내용을 넣지 않습니다.
  - 폼에서 개인정보를 적지 말라고 안내하고, 사용자가 직접 삭제할 수 있게 합니다.
  - RLS는 이 코드베이스에서 원래 "코드 실수에 대한 2차 방어"입니다. 앱 코드는 어떤 GUC든 설정할 수 있으므로, `set_staff_scope` 호출 지점을 `support/admin.py` 하나로 묶는 것이 이 설계의 핵심입니다.

### 4.4 Django 앱 `intro/support`
- `apps.py`: `name="intro.support"`, `label="support"`, `verbose_name="고객센터"`
- `settings.py`
  - `INSTALLED_APPS`에서 `"intro.notify"` 다음에 `"intro.support"`를 넣습니다.
  - 앱 설정 블록에 `INTRO_SUPPORT_EMAIL = env("INTRO_SUPPORT_EMAIL", "") or ""`를 넣습니다. 비우면 알림을 보내지 않는다는 주석을 붙입니다.
- `models.py`: `class Inquiry(OwnedModel)`
  - 선택지(필드보다 앞에 둡니다)
    - `Category(TextChoices)`: start/시작하기, resume/이력서·저장, autofill/채용 사이트 자동 작성, japan/일본 채용, ai/지원 현황·AI, library/경험 보관함, account/계정·보안·탈퇴, other/기타·제안
    - `Status`: open/접수, answered/답변 완료
    - `Lang`: ko/한국어, en/English
  - 필드
    - `category = CharField("분류", max_length=16, choices)`
    - `subject = CharField("제목", max_length=100)`
    - `body = TextField("내용")`
    - `lang = CharField("답변 언어", max_length=2, choices, default="ko")`
    - `status = CharField("상태", max_length=10, choices, default="open")`
    - `answer = TextField("답변", blank=True, default="")`
    - `answered_at = DateTimeField("답변 시각", null=True, blank=True)`
  - `class Meta(OwnedModel.Meta)`: `verbose_name = verbose_name_plural = "문의"`
  - `__str__`은 `f"문의 {str(self.pk)[:8]}"`입니다. **제목을 넣지 않습니다.** 이 값은 `django_admin_log.object_repr`에 남고, 그 기록은 탈퇴 뒤에도 남기 때문입니다.
  - docstring에 "운영자가 읽어야 하므로 봉인하지 않는다(ADR-0008)"를 적습니다.
- `schemas.py`
  - `InquiryIn`은 `bank_schemas._Strict` 패턴(`extra="forbid"`)을 따릅니다.
    - `category: Literal[8개]`
    - `subject: str = Field(min_length=1, max_length=100)`: validator로 공백을 하나로 접고 trim합니다. 비면 `ValueError`입니다.
    - `body: str = Field(min_length=10, max_length=3000)`: validator로 CRLF를 LF로 바꾸고 trim합니다. 10자 미만이면 `ValueError`입니다.
    - `lang: Literal["ko","en"] = "ko"`
    - 오류 메시지에 입력값을 넣지 않습니다. Ninja는 `input`을 지웁니다.
  - `InquiryOut(Schema)`: `id: UUID, category, subject, body, lang, status, answer, created_at: datetime, answered_at: datetime|None`
    - `@staticmethod resolve_answer(obj)`는 `answered`일 때만 답변을 돌려주고, 아니면 `""`입니다. 운영자가 쓰다 만 답이 새지 않게 합니다.
- `api.py`: `Router(tags=["고객센터"])`, `HOURLY_LIMIT=5`, `DAILY_LIMIT=20`, `LIST_LIMIT=50`. `intro/api.py`에서 `api.add_router("/support", support_router)`로 연결합니다.
  - `POST /inquiries` → 201 `InquiryOut`
    1. 레이트 리밋: `hit(f"support:h:{pk}", limit=5, window_seconds=3600) and hit(f"support:d:{pk}", limit=20, window_seconds=86400)`. 아니면 `HttpError(429, "문의를 너무 자주 보냈어요. 잠시 후 다시 보내 주세요.")`
    2. 생성: `Inquiry.objects.create(owner=user, …)`
    3. 감사: `record("support.inquiry.create", actor=user, subject_id=user.pk, target=inquiry, meta={"category": …, "chars": len(body)})`
    4. 알림: `transaction.on_commit(partial(notify_new_inquiry, inquiry.pk, inquiry.category, inquiry.created_at))`
  - `GET /inquiries` → `list[InquiryOut]`: `for_owner(user).order_by("-created_at")[:50]`
  - `GET /inquiries/{inquiry_id: UUID}` → `get_object_or_404(for_owner…)`. 남의 것은 404입니다.
  - `DELETE /inquiries/{inquiry_id}` → 204. 삭제 전에 `record("support.inquiry.delete", …, target=inquiry)`를 남깁니다.
- `notify.py`: `notify_new_inquiry(inquiry_id, category, created_at)`
  - `settings.INTRO_SUPPORT_EMAIL`이 비면 return합니다.
  - 메일: `EmailMessage(subject=f"[intro] 새 고객 문의 ({라벨})", body=…, to=[주소]).send(using="default")`
    - 본문 줄: `새 고객 문의가 접수됐어요.`, `문의 번호: {uuid}`, `분류: {라벨}`, `접수 시각: {localtime:%Y-%m-%d %H:%M}`, 빈 줄, `제목과 내용은 메일에 넣지 않아요. 관리자 화면의 고객센터 › 문의에서 확인하세요.`
    - 관리자 경로(`ADMIN_URL`)는 넣지 않습니다.
  - 예외가 나면 `logger.warning("고객 문의 알림 메일을 보내지 못했습니다(문의 %s, %s).", id, type(exc).__name__)`만 남기고 넘어갑니다. 본문은 넣지 않고 `exc_info`도 쓰지 않습니다.
  - console 백엔드는 메일 전체를 stdout에 찍습니다. 그래서 메일 자체에 내용을 넣지 않습니다.

### 4.5 RLS와 관리자
- `security/rls.py`에 다음을 추가합니다.
  - `set_staff_scope(scope: str|None)`
    - PostgreSQL에서만 `SELECT set_config('app.staff_scope', %s, true)`를 실행합니다(None이면 `''`).
    - docstring에 "운영자 정책이 있는 테이블에만 영향, 관리자에서 권한 확인 뒤에만 호출"을 적습니다.
  - `enable_staff_policy(table, scope) -> migrations.RunPython`
    - `enable_owner_rls`와 같은 vendor 가드를 둡니다.
    - scope는 `^[a-z][a-z_]{0,30}$`로 검증합니다.
    - forward:
      ```sql
      CREATE POLICY staff_{scope}_read ON "{table}" FOR SELECT USING (current_setting('app.staff_scope', true) = '{scope}')
      CREATE POLICY staff_{scope}_answer ON "{table}" FOR UPDATE USING (…같은 식…) WITH CHECK (…같은 식…)
      ```
    - backward: 두 정책을 `DROP POLICY IF EXISTS`로 지웁니다.
- 마이그레이션
  - `0001_initial`은 `makemigrations support`로 만듭니다.
  - `0002_row_level_security`: `operations = [enable_owner_rls("support_inquiry"), enable_staff_policy("support_inquiry", "support")]`
- `admin.py`
  - `enable_support_scope(request)`: `user.is_active and user.is_staff and (has_perm("support.view_inquiry") or has_perm("support.change_inquiry"))`이면 `set_staff_scope("support")`를 부릅니다.
  - `InquiryAdminForm(ModelForm)`
    - `fields=("status","answer")`
    - `answer = forms.CharField(label="답변", required=False, max_length=5000, widget=Textarea(rows=12))`
    - `clean()`: 상태가 answered인데 답이 비면 `add_error("answer", "답변을 적어야 ‘답변 완료’로 바꿀 수 있어요.")`
  - `@admin.register(Inquiry) InquiryAdmin`
    - `form`
    - `list_display=("short_id","created_at","category","lang","status","answered_at")`. 제목과 이메일은 목록에 넣지 않습니다.
    - `list_filter=("status","category","lang")`, `ordering=("-created_at",)`, `actions=None`, `search_fields`는 두지 않습니다.
    - `fields=("short_id","owner","created_at","category","lang","subject","body","status","answer","answered_at")`
    - `readonly_fields`: status와 answer를 뺀 나머지
    - `short_id`: `@admin.display(description="문의 번호")`
    - `has_add_permission`과 `has_delete_permission`은 False
    - `get_queryset`: `enable_support_scope(request)` 다음에 `super().get_queryset(request).select_related("owner")`
    - `render_change_form(self, request, context, add=False, change=False, form_url="", obj=None)`: GET이고 obj가 있으면 `record("support.inquiry.staff_view", actor=request.user, subject_id=obj.owner_id, target=obj)`를 남긴 뒤 super를 부릅니다.
    - `save_model`
      - answered이고 (`"answer"` 또는 `"status"`가 `form.changed_data`에 있거나 `answered_at`이 None)이면 `answered_at=timezone.now()`
      - open이면 `answered_at=None`
      - super 다음에 `record("support.inquiry.answer" if answered else "support.inquiry.update", actor=…, subject_id=obj.owner_id, target=obj, meta={"status": obj.status, "chars": len(obj.answer)})`
- 운영자 준비
  - `createsuperuser`로 계정을 만들거나, staff 계정에 `support | 문의 | view/change` 권한만 줍니다.
  - 관리자 화면은 Django 주소로 직접 엽니다(로컬 `http://localhost:8000/admin/support/inquiry/`). 운영에서는 기존 원칙대로 VPN/IP 제한 뒤에 둡니다.

### 4.6 내보내기·탈퇴·보관
- `accounts/api.py` `export_my_data`에 `"inquiries"`를 추가합니다.
  - 값: `[{category, subject, body, lang, status, answer(답변 완료일 때만, 아니면 ""), created_at, answered_at}]`(ISO 문자열)
  - `Inquiry.objects.for_owner(user)`로 읽습니다.
- 탈퇴: `user.delete()`가 CASCADE로 문의를 지웁니다. RLS 아래에서도 본인 행이라 지워집니다. 코드는 바꾸지 않고 테스트로 확인합니다.
- 보관 원칙
  - 서버의 문의와 답변: 사용자가 지우거나 탈퇴할 때까지 보관하고, 그때 바로 지웁니다.
  - 백업 사본: 백업 보존 기간이 지나면 지워집니다.
  - 메일로 받은 문의: 서버에 없습니다. 메일함 보관은 내부 관리계획에 정합니다(docs/01에만 적고 방침에서는 약속하지 않음).
  - `.env.example`에 주석 `# INTRO_SUPPORT_EMAIL=`(새 문의 알림 받을 운영자 메일, 문의 번호·분류만 보냄)을 추가합니다.

### 4.7 방침 문구 (`policy-page.tsx`, 적용일 `2026년 12월 7일 적용`/`Effective December 7, 2026`)

**privacy**
- "푸시 알림" 다음에 새 절을 넣습니다: `["고객센터 문의","Help center inquiries", KO, EN]`
  - KO: `로그인한 상태에서 고객센터로 문의하면 분류·제목·내용·표시 언어와 보낸 시각을 계정과 함께 서버에 저장합니다. 답변을 위해 권한 있는 운영자가 관리자 화면에서 문의와 계정 이메일을 읽고 답변을 적으며, 운영자가 문의를 열거나 답할 때마다 보안 감사 기록에 남습니다. 문의는 이력서처럼 회원별 키로 암호화하지 않으므로 이력서 내용, 주민등록번호, 다른 사이트 비밀번호 같은 개인정보는 적지 마세요. 새 문의가 오면 운영자에게 알림 메일을 보내지만 메일에는 문의 번호와 분류만 넣습니다. 로그인하지 않았거나 서버에 연결할 수 없을 때는 메일 앱으로 보내게 되며, 이때 보낸 주소와 내용은 사용하는 메일 서비스를 거쳐 운영자 메일함으로 전달되고 intro 서버에는 저장하지 않습니다.`
  - EN: `If you send an inquiry from the help center while signed in, we store its category, subject, message, display language and time on our server with your account. To answer it, an authorized operator reads the inquiry and your account email in the admin screen and writes a reply; each time an operator opens or answers an inquiry, it is recorded in the security audit log. Inquiries are not encrypted with a per-member key like your résumé, so don't include résumé text, resident registration numbers or passwords for other sites. When a new inquiry arrives we email the operator a notice containing only the inquiry number and category. If you are not signed in or the server is unreachable, you send it with your mail app instead; your address and message then travel through your mail service to the operator's mailbox and are not stored on the intro server.`
- "회원 계정": "로그인, 확인 코드 발송, 계정 보호에만 씁니다" → `로그인, 확인 코드 발송, 계정 보호와 고객센터 문의 답변에만 씁니다.`
  - EN: `…only for sign-in, verification codes, account protection and answering your help center inquiries.`
- "탈퇴": "계정에 저장한 이력서와 일본어판도 이때 함께 지웁니다." 뒤에 `고객센터 문의와 답변도 함께 지웁니다.` / `Your help center inquiries and replies are deleted as well.`
- "보관 기간과 삭제" 끝에 `고객센터 문의와 답변은 ‘내 문의’에서 지우거나 탈퇴할 때까지 보관하고, 그때 바로 지웁니다. 서버 백업에 남은 사본은 백업 보존 기간이 지나면 지워집니다.` / `Help center inquiries and replies are kept until you delete them under My inquiries or delete your account, and are removed right away then. Copies in server backups are removed when the backup retention period ends.`
- "접속과 문의" 둘째·셋째 문장 → `운영자에게 메일로 문의하면 보낸 주소와 문의 내용이 사용하는 메일 서비스를 거쳐 전달됩니다. 개인정보 열람·수정·삭제에 관한 문의는 고객센터나 아래 주소로 받을 수 있습니다.` / `If you email the operator, your address and message are delivered through your mail service. Use the help center or the contact below for questions about access, corrections or deletion.`

**terms**
- "계정과 탈퇴" 다음에 `["고객센터","Help center", …]`를 넣습니다.
  - KO: `자주 묻는 질문은 서비스 사용을 돕는 안내이며 실제 화면과 다를 수 있습니다. 문의에는 가능한 한 빨리 답하지만 답변 시점을 보장하지 않습니다. 로그인한 계정은 고객센터에서 시간당 5건, 하루 20건까지 문의를 보낼 수 있고, 보낸 문의는 ‘내 문의’에서 확인하거나 지울 수 있습니다.`
  - EN: `The FAQ is guidance for using the service and may differ from what you see. We try to answer quickly but can't guarantee when. Signed-in accounts can send up to 5 inquiries an hour and 20 a day, and can view or delete them under My inquiries.`

## 5. 구현 단계 (커밋 계획)

**커밋 1 `Store help center inquiries with owner and operator row-level security`**
1. `intro/security/rls.py`: `set_staff_scope`, `enable_staff_policy`
2. `intro/support/`: `__init__.py`, `apps.py`, `models.py`, `schemas.py`, `api.py`, `admin.py`, `notify.py`, `migrations/__init__.py`, `0001_initial.py`(생성), `0002_row_level_security.py`
3. `config/settings.py`, `intro/api.py`, `accounts/api.py`(내보내기), `.env.example`, `apps/api/README.md`(앱 표에 `intro/support` 한 줄 + 관리자 답변 경로 한 줄)
4. `tests/test_support.py`, `tests/test_rls.py`(6절)

**커밋 2 `Add FAQ data, search and mail helpers for the help center`**
- `src/lib/help-faq.ts`, `help-search.ts`, `help-mail.ts`, `help.test.ts`
- `package.json`의 `"test"` 끝에 `src/lib/help.test.ts`를 덧붙입니다.

**커밋 3 `Add the help center page with FAQ search and inquiries`**
- `src/lib/inquiries.ts`
- `src/components/help/`: `help-center.tsx`, `faq-board.tsx`, `inquiry-form.tsx`, `mail-fallback.tsx`, `my-inquiries.tsx`, `use-inquiries.ts`, `use-location-hash.ts`. 모두 "use client"입니다.
- `src/app/(app)/help/page.tsx`, `app-sidebar.tsx`, `ui.tsx`(Chip accent), `globals.css`

**커밋 4 `Move the FAQ to the help center and update policies`**
- `guide/page.tsx`, `src/app/page.tsx`(푸터만), `policy-page.tsx`(4.7과 연락처), `settings/security/page.tsx`
- `tests/browser/help.spec.mjs`(새 파일), `tests/browser/landing.spec.mjs`(푸터 테스트 추가)

**커밋 5 `Document help center storage, operator access and retention`**
- `docs/01-security.md`
  - 등급 2 행에 "고객센터 문의(`support.Inquiry`: 분류·제목·내용·답변), RLS(소유자 + 운영자 정책)"를 추가합니다.
  - 3.3 "운영자" 행 → "…, 이력서·자소서 본문은 관리자 화면에 없음(고객 문의만 운영자가 읽음, 3.4b)"
  - 3.2에 운영자 정책 문단을 추가합니다.
  - 새 3.4b "고객센터 문의"(4.3~4.6 요약, 감사 action 목록, 한도, 메일함 보관은 내부 관리계획)
  - 3.7 검증·레이트 리밋 항목, 6절 표에 행 추가
- `docs/02-ui-design.md`
  - `/guide` 행 수정, `/help` 행 추가, 푸터 행을 "사용 가이드·고객센터 링크"로 수정
  - `### 고객센터 (/help)` 절 추가
- `docs/04-architecture.md`: 모듈 트리에 `support/` 추가, ER에 `USER ||--o{ INQUIRY`와 INQUIRY 속성 추가, "소유 테이블" 문장 수정
- `docs/adr/0008-support-inquiries-operator-access.md`
  - 상태: 채택 2026-12-07
  - 맥락·결정·결과·검토한 대안은 4.3을 따릅니다.
  - `docs/adr/README.md` 표에 행을 추가합니다.
- `apps/web/README.md`: "고객센터" 짧은 절(두 경로, `INTRO_SUPPORT_EMAIL`, 관리자 주소)
- 이 문서를 `docs/design/help-center.md`로 저장합니다.

## 6. 테스트

**웹 단위 테스트 `src/lib/help.test.ts`**
- 데이터
  - id 형식과 중복
  - 모든 분류에 1개 이상, 15 ≤ 개수 ≤ 25(현재 23)
  - `supported`·`edit`·`storage` 존재
  - 링크는 `/`로 시작하고 `//`로 시작하지 않음
  - 모든 ko·en 문자열이 비어 있지 않고 "Vercel"이 없음
  - `INQUIRY_CATEGORIES` id = 7개 분류 + `other`(순서 유지)
- 정규화
  - `normalizeForSearch("Ｃｈｒｏｍｅ  확장")==="chrome확장"`
  - `normalizeForSearch("자동　작성")==="자동작성"`
  - `queryTokens("  PC   크롬 pc ")` → `["pc","크롬"]`, 빈 문자열 → `[]`, 단어 10개 → 길이 8
- 검색
  - 검색어가 없고 `all`이면 23개가 원래 순서
  - `japan`이면 2개
  - `"chrome"` → `supported`와 `install`을 포함하고 `counts.autofill ≥ 2`
  - `"자동작성"` → 1개 이상
  - `"첨부 파일"` → 첫 결과 `attachments`
  - `"없는질문xyz"` → 결과 0, `counts.all===0`
  - `searchFaq(FAQ,"chrome","japan","ko").results.length===counts.japan`
  - 인라인 fixture 두 개로 질문 일치가 답 일치보다 앞섬
  - `"attachments"`는 en에서 첫 결과 `attachments`, ko에서 0개
- 강조

| 입력 | 기대 결과 |
|---|---|
| `("PC Chrome(106 이상)",["chrome"])` | `[PC ][Chrome✓][(106 이상)]` |
| `("빈칸 자동 작성을", queryTokens("자동작성"))` | `[빈칸 ][자동 작성✓][을]` |
| `("ＰＣ 크롬",["pc"])` | `[ＰＣ✓][ 크롬]` |
| `("자동 작성",["자동","동작"])` | `[자동 작✓][성]` |
| `("a(b)*c", queryTokens("(b)*"))` | `[a][(b)*✓][c]` |
| `("😀 chrome",["chrome"])` | `[😀 ][chrome✓]` |

  - 모든 경우 조각을 이으면 원문과 같습니다. 토큰이 없으면 조각 1개입니다.
- `faqIdFromHash`: `"#faq-storage"`→`"storage"`, `"#faq-nope"`·`"#storage"`·`""` → null
- 초안
  - 빈 초안 → 세 필드 모두 required
  - `cleanDraft`: 제목 `"  탈퇴   후\n재가입 "`→`"탈퇴 후 재가입"`, 내용 CRLF와 앞뒤 공백 정리
  - 내용 5자 → short, 3001자 → long, 제목 101자 → long, 이모지 10개 내용 → 유효
- 메일
  - 짧은 초안 → `truncated:false`
    - `new URL(href)`의 `searchParams.get("subject")==="[intro 문의] 계정·보안·탈퇴 · 탈퇴 후 재가입"`
    - body에 `"\r\n둘째 줄"`이 있고, `"분류: 계정·보안·탈퇴\r\nintro 고객센터에서 작성한 메일이에요."`로 끝남
    - href에 `%0D%0A`가 있고 날 줄바꿈과 공백이 없음
  - 내용 `"A&B?C#D=E%F+G"`를 디코드하면 그대로
  - 내용 `"가".repeat(3000)` + 제목 `"나".repeat(100)` → `truncated:true`, `href.length ≤ 2000`, 안내 문구와 꼬리를 포함
  - `"\uD800"`가 있어도 예외가 나지 않음
  - en 제목은 `[intro inquiry]`로 시작
  - `copyText`에 전체 내용이 들어 있음

**API `tests/test_support.py`** (`URL="/api/v1/support/inquiries"`, `payload(**o)`, `post(c, data)` 헬퍼)
- 로그인 없이 GET·POST·DELETE → 401
- 왕복
  - 201에서 status open, answer "", answered_at None
  - 목록 = [항목], 상세가 같음
- 정규화: 제목 공백 접기, 내용 CRLF·trim
- parametrize 422: category "billing", 제목 ""/"   ", 제목 101자, 정리 후 9자 내용, 3001자, 추가 키 `owner`, lang "fr". 모두 422이고 행이 생기지 않음(`owner_scope`로 count 0)
- 격리: other_user의 상세·DELETE → 404, 목록 [], 행은 그대로 남음
- 답변 노출: ORM으로 open + `answer="초안"` → API 응답의 answer ""; answered로 바꾸면 "초안"
- 한도: 5번 201, 6번째 429(행 5개). `monkeypatch.setattr("intro.support.api.HOURLY_LIMIT", 100)`이면 21번째에 429
- 감사: create meta == `{"category":"account","chars":len(body)}`이고 덤프에 제목·내용 단어가 없음. delete 이벤트 확인
- 알림
  - `settings.INTRO_SUPPORT_EMAIL="ops@example.com"` + `mailoutbox` + `with django_capture_on_commit_callbacks(execute=True):` → 1통, to, 문의 id와 분류 라벨이 있고 제목·내용이 없음
  - 설정이 비면 0통
  - `EmailMessage.send`를 예외로 바꿔도 201이고, caplog에 내용이 없음
- 내보내기(`require_recent_auth` monkeypatch): `inquiries[0].subject`가 있음
- 탈퇴: `DELETE /me` 뒤 `owner_scope(user_id)` count 0
- 관리자(`admin_client`, `reverse("admin:support_inquiry_changelist"|"_change"|"_add"|"_delete")`)
  - 사용자 API로 만든 뒤 **`set_current_owner(None)`**을 부르고 관리자 요청을 보냅니다.
  - 목록 200이고 본문에 제목이 없음
  - 변경 화면 200에 내용이 있고, `staff_view` 감사의 actor_type이 "staff", subject_id가 user.pk
  - POST `{"status":"answered","answer":"답","_save":"Save"}` → 302. answered_at이 설정되고 `answer` 감사 meta가 맞음. 사용자 상세에 답이 보임
  - 빈 답으로 answered → 200, 상태는 open 그대로
  - add/delete → 403
  - 권한 없는 staff → 403, 일반 사용자 → 302
  - `LogEntry.object_repr`가 `"문의 "`로 시작하고 제목이 없음
- 마지막에 `set_staff_scope(None)`을 부릅니다.

**PostgreSQL 전용 `tests/test_rls.py::test_support_owner_and_staff_policies`**
- 준비: user 소유 문의 1개
- 확인 순서
  1. `set_current_owner(None)`이면 0개, other_user 범위에서도 0개
  2. `set_staff_scope("support")`이면 1개이고 `.update(status="answered")`가 1
  3. 같은 범위에서 남의 소유로 create → `DatabaseError`(atomic 안에서)
  4. `.delete()`가 0이고 행이 남아 있음
  5. 끝에 `set_staff_scope(None)`
- **`set_config(...,true)`는 테스트 트랜잭션이 끝날 때까지 남습니다.** 단계마다 명시적으로 되돌립니다.

**Playwright `tests/browser/help.spec.mjs`** (세션 mock은 `landing.spec.mjs` 방식)
1. FAQ(signedOut)
   - "첨부 파일" → 상태 `‘첨부 파일’ 검색 결과`, `#faq-attachments`와 `mark.help-hit`
   - "자동작성" → 1개 이상
   - 칩 `/^일본 채용/` → `aria-pressed=true`, `.faq-entry` 2개
   - "없는질문xyz" → 빈 문구 → `문의하기` 버튼 → 제목 칸 값 "없는질문xyz"이고 포커스
2. 딥링크
   - `/help#faq-storage` → `#faq-storage details`에 `open`
   - `/guide#faq` → `자주 묻는 질문 보기` href `/help#faq`
   - 주 메뉴 `고객센터` href `/help`
3. 로그아웃 메일
   - `**/api/v1/support/**` 호출을 기록하고 abort합니다.
   - 빈 상태로 메일 링크 클릭 → `분류를 골라 주세요.`, `내용을 적어 주세요.`
   - combobox `분류` → option `계정·보안·탈퇴`, 제목과 두 줄 내용 입력
   - `new URL(href)` 확인: 프로토콜 `mailto:`, pathname은 주소, subject와 body는 단위 테스트와 같은 값
   - `.mail-address`에 주소, `주소 복사` 버튼이 보임
   - 기록한 호출이 []
4. 서버 불가: 세션 응답 502 HTML → `지금은 문의 서버에 연결할 수 없어` 문구, 메일 링크가 보이고 `내 문의`는 없음
5. 로그인
   - GET은 답변 완료 항목 1개, POST는 201 echo(id `0193bbbb-…`), DELETE는 204
   - 기존 항목 `답변 완료`, 펼치면 답이 보임
   - 메일 링크 0개
   - 분류 `채용 사이트 자동 작성`으로 보내기 → posts가 `[{category:"autofill",subject,body,lang:"ko"}]`, 성공 문구, 맨 위 항목 `접수`, 제목 칸 비워짐
   - 지우기 → dialog `삭제` → DELETE id 기록, 항목 사라짐
6. 로그인 + POST 429 → `문의를 너무 자주 보냈어요` alert와 메일 링크

`landing.spec.mjs`에는 `footer.landing-footer`의 `고객센터` 링크 href가 `/help`인지 확인하는 테스트를 추가합니다.

**명령**
```bash
cd apps/api && uv run ruff check . && uv run ruff format --check . && uv run pytest \
  && DJANGO_SETTINGS_MODULE=config.settings_test uv run python manage.py makemigrations --check --dry-run
# PostgreSQL이 있으면(없으면 CI가 확인):
POSTGRES_DB=intro POSTGRES_USER=intro_app POSTGRES_PASSWORD=intro_dev_pw POSTGRES_HOST=localhost \
  POSTGRES_SSLMODE=disable uv run pytest tests/test_rls.py tests/test_support.py
cd apps/web && npm run lint && npm test && npx next typegen && npx tsc --noEmit && npm run build
STATIC_EXPORT=1 npm run build        # 정적 미리보기에서도 /help가 만들어지는지(선택)
npx playwright test -c node_modules/.cache/playwright.chrome.config.mjs tests/browser/help.spec.mjs tests/browser/landing.spec.mjs
npx playwright test -c node_modules/.cache/playwright.chrome.config.mjs   # 전체 회귀
```

**수동 확인**
1. Django와 Next를 띄우고 `createsuperuser`로 운영자를 만듭니다.
2. 로그인한 상태에서 문의를 보냅니다. API 터미널에 내용 없는 알림이 찍히는지 봅니다(`INTRO_SUPPORT_EMAIL`을 설정했을 때).
3. `/admin/support/inquiry/`에서 답합니다.
4. `/help`의 내 문의에서 `답변 완료`를 확인합니다.

## 7. 완료 기준
1. 사이드바에서 "사용 가이드" 다음에 `고객센터`가 있습니다. 랜딩 푸터에는 `고객센터`(/help)가 있고 `/guide#faq` 링크가 없습니다. `/guide`에는 FAQ 대신 안내 카드가 있습니다.
2. FAQ 동작
   - 23개, 7개 분류 칩과 개수가 보입니다.
   - 전각·대소문자·띄어쓰기를 무시한 AND 검색, 안전한 강조, 결과 수 알림이 됩니다.
   - 빈 결과에서 `문의하기`로 이어집니다.
   - `#faq-<id>`로 열면 그 항목이 펼쳐집니다.
3. 로그아웃·API 불가·서버 실패 때는 네트워크 요청 없이 `mailto:` 링크가 만들어집니다. 제목·본문 인코딩이 맞고 2,000자 안이며, 주소와 내용 복사가 됩니다.
4. 로그인 상태에서는 서버에 접수되고 "내 문의"에 바로 보입니다. 답변 완료 표시, 답변 보기, 삭제가 됩니다. 다른 사용자의 문의는 404입니다.
5. 관리자
   - 운영자만 목록(내용 없음)과 상세를 봅니다. 답변하면 `answered_at`이 기록되고, 열람과 답변이 감사 기록에 남습니다.
   - 추가와 삭제는 할 수 없습니다.
   - PostgreSQL에서 관리자 범위 밖으로는 한 행도 보이지 않습니다.
6. 감사 meta, 로그, 알림 메일, `django_admin_log`에 제목과 내용이 없습니다.
7. 내보내기에 문의가 들어가고, 탈퇴하면 문의가 지워집니다.
8. 처리방침, 약관, 보안 센터, docs/01·02·04, ADR-0008이 실제 동작과 같습니다.
9. 6절의 명령이 모두 통과합니다.

## 8. 위험·주의점
- **GUC 수명**
  - `set_config(...,true)`는 트랜잭션 단위입니다. 운영에서는 요청마다 사라집니다(`ATOMIC_REQUESTS`).
  - 테스트에서는 바깥 트랜잭션 끝까지 남습니다. 관리자 테스트 전 `set_current_owner(None)`, 끝에 `set_staff_scope(None)`이 없으면 운영자 정책이 고장 나도 테스트가 통과합니다.
  - `ATOMIC_REQUESTS`를 끄면 운영자 범위가 바로 사라집니다. settings 주석에 의존 관계를 적습니다.
- **호출 지점**: `set_staff_scope`는 `support/admin.py`에서만 부릅니다. 다른 앱에 운영자 정책을 더하지 않습니다.
- **내용 노출 경로**: `__str__`, 목록 열, 관리자 메시지, 알림 메일, console 백엔드 출력, 로그. 모두 문의 번호와 분류만 씁니다.
- **Next·React**
  - 해시는 `useSyncExternalStore`로만 읽습니다.
  - 같은 페이지 앵커는 일반 `<a href="#…">`를 씁니다. `<Link>`는 pushState라서 `hashchange`가 나지 않습니다.
  - `useSearchParams`는 쓰지 않습니다(Suspense 필요).
  - effect 안에서 setState를 바로 부르지 않습니다. `details`의 `onToggle`은 값이 다를 때만 기록합니다.
- **Node 테스트 제약**
  - 테스트 대상 모듈은 `./x.ts`로 import하고, 타입은 `import type` 또는 인라인 `type`을 씁니다.
  - `@/` 값 import, `api.ts` import, enum, 매개변수 프로퍼티는 쓰지 않습니다.
  - `toWellFormed`는 Node 22와 esnext lib에서 확인했습니다.
- **mailto**
  - 길이를 2,000자로 제한하고, 줄바꿈은 CRLF로 보냅니다.
  - `+`는 `%2B`로 인코딩되는지 확인합니다.
  - 메일 앱이 없는 PC가 많으므로 주소와 복사 버튼은 항상 보이게 둡니다.
  - Playwright에서는 유효한 메일 링크를 클릭하지 말고 href만 검사합니다.
- **Ruff**: 한글은 폭 2로 계산됩니다(줄 110). S608을 피하도록 정책 SQL에 `SELECT … FROM` 형태를 쓰지 않습니다. 현재 식은 해당하지 않습니다.
- **F와 겹침**: `src/app/page.tsx`에서는 푸터 nav 한 줄과 CONTACT→SUPPORT_EMAIL만 바꿉니다. `landing.css`는 건드리지 않습니다.
- **함께 고치는 파일**: `package.json` test, `policy-page.tsx`, `accounts/api.py`, `settings.py`, docs. 덮어쓰지 말고 덧붙입니다.
- **사실 유지**
  - FAQ와 방침은 코드가 바뀌면 같이 고칩니다.
  - 보안 센터는 목데이터이고 내보내기 버튼도 동작하지 않으므로, 내보내기 화면이 있다고 말하지 않습니다.
  - 레이트 리밋은 LocMem 캐시라서 운영에서 여러 프로세스면 Redis가 필요합니다(기존과 같음).
- **운영자 권한 범위**: 권한 있는 운영자는 모든 문의를 읽을 수 있습니다. 계정 수를 줄이고, 공개 출시 전에 MFA·IP 제한을 적용합니다(docs/01 로드맵).

### Critical Files for Implementation
- /home/claude/intro/apps/api/intro/security/rls.py
- /home/claude/intro/apps/api/intro/support/admin.py (새 파일; models.py, api.py, migrations/0002_row_level_security.py와 함께)
- /home/claude/intro/apps/web/src/lib/help-search.ts (새 파일; help-faq.ts, help-mail.ts, help.test.ts와 함께)
- /home/claude/intro/apps/web/src/components/help/inquiry-form.tsx (새 파일; help-center.tsx, faq-board.tsx, mail-fallback.tsx, my-inquiries.tsx와 함께)
- /home/claude/intro/apps/web/src/components/policy-page.tsx
