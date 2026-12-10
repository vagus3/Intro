# 기능 A 설계: 이력서 전환 + 개인정보 + 서버 저장 DB

브랜치는 `feature/resume-profile`이고 `main` 3565011에서 분기합니다. 이 문서만 보고 구현할 수 있게 결정을 모두 적었습니다. 문서에 없는 선택이 필요하면 저장하지 않거나 덮어쓰지 않는 쪽을 고르세요. 새로 쓰는 Next API는 없어서 `node_modules/next/dist/docs` 확인이 필요한 부분도 없습니다.

---

## 1. 현재 상태

**이름**
- 사이드바는 "자기소개서 작업실"입니다(`components/app-sidebar.tsx:15`). `SealNote`에는 "작성한 원본은 이 브라우저에 보관돼요"라고 적혀 있습니다.
- 탭은 "내 자기소개서"입니다(`components/writing-tabs.tsx:8`).
- 화면 제목은 `resume-editor.tsx:115`, 메타데이터는 `app/(app)/dashboard/page.tsx:4`에 있습니다.
- 같은 이름이 나오는 곳은 다음과 같습니다.
  - 랜딩: `app/page.tsx:33`, `landing/header.tsx:26`
  - 가이드: `guide/page.tsx:15-20,40,60-61`
  - `job-sites.tsx:63,181-182`, `form-assistant.tsx:107,178-180,189`
  - `system-settings.tsx:35`
  - 정책: `policy-page.tsx:7,12,15-16,21,30`
  - 확장: `browser-extension/worker.js:115`
- 푸시 문구 "자기소개서 초안"(`applications/stream.py`, `push-notifications.tsx`)은 문항 답변 초안을 가리키므로 이력서 화면과 관계가 없습니다.

**이력서 데이터**
- 프로필 키는 15개입니다(`lib/resume.ts`의 `labels`: body, name, school, email, phone, major, portfolio, project, period, company, role, action, result, motivation, kana).
- `lib/experiences.ts`의 `ResumeRecord = {profile, entries}`를 localStorage `intro.resume.source.v1`에 저장합니다.
- 저장 형식은 평평한 프로필 키에 `entries`를 더한 JSON입니다. `serializeRecord`가 첫 경력 항목을 company/role/action/result로 복사하고, 내용이 없으면 null을 돌려줍니다.

**편집 화면** (`components/resume-editor.tsx`)
- 섹션 순서는 자기소개(body, motivation) → 기본 정보(name, email, phone) → 학력(school, major) → 경력 → 프로젝트·활동입니다.
- 즉 연락처(휴대폰)·이메일·이름은 이미 있습니다. 없는 것은 주소/거주지, 생년월일, 영문 이름입니다.
- portfolio/project/period/company/role/action/result는 항목에서 만들어집니다. kana는 일본어판에서만 씁니다.
- 각 항목에는 `fieldset id="entry-{id}" tabIndex=-1`이 붙어 있습니다.

**저장 방식**
- `components/use-resume.ts`의 `changeResume`가 키를 누를 때마다 localStorage에 바로 씁니다.
- localStorage를 쓸 수 없으면 `volatile` 변수에 두고 "현재 탭에만 보관 중"으로 표시합니다.
- 다른 탭과는 `storage` 이벤트로 맞춥니다.
- 탈퇴 시 `lib/auth.ts`의 `clearLocalData()`가 `intro.*` 키와 IndexedDB `intro-resume-evidence`를 지우고 `intro-resume-changed`를 보냅니다.

**일본어판**
- `components/use-japanese.ts`가 `intro.resume.ja.v1`(`{profile, entries, sources}`)를 다룹니다.
- 번역은 `lib/translate.ts`에서 `POST /api/v1/ai/translate`로 보냅니다. 서버는 `name`을 known 값으로 가리고, 이메일·전화번호는 정규식으로 가립니다.
- `translationFields`에는 연락처가 없습니다.

**첨부 파일**: IndexedDB에 항목 id 기준으로 저장합니다(`lib/resume-files.ts`).

**자동 작성**
- 칸 종류는 `public/bridge/form.js`의 `rules`가 판정합니다. 주소·생년월일 규칙은 없고, `type=date` 입력은 읽지 않습니다.
- 채울 값은 `lib/application-form.ts`의 `draft()`가 만듭니다.
- 확장 0.7.0은 zip으로 배포합니다(`apps/web/README.md:45`).

**서버**
- `vault.Profile`(`data_ct` SealedJSON)이 있지만 쓰는 API가 없습니다. `applications/stream.py`가 이름 마스킹용으로 읽고, 내보내기에 포함될 뿐입니다.
- `vault.Experience` CRUD는 있지만 웹의 `/vault`는 목데이터입니다.
- 이미 있는 장치:
  - 봉인: `security/sealed.py`, `common/models.OwnedModel`
  - RLS 마이그레이션: `vault/0002`, `notify/0002`
  - 내보내기 `POST /me/export`, 탈퇴 `DELETE /me`(`vault.shred` 뒤 cascade 삭제, 재인증 필요)

**이력서는 브라우저에만 있다고 적힌 곳**
- 정책 "회원 계정" 섹션
- `account-settings.tsx:266`
- `apps/web/README.md:32`
- `docs/01-security.md:27,124`
- 사이드바 `SealNote`

---

## 2. 목표와 범위

**목표**
1. 화면 이름을 "이력서"로 바꿉니다. 경로 `/dashboard`는 그대로 둡니다.
2. 인적 사항을 추가합니다: 영문 이름, 생년월일, 우편번호, 시·도, 시·군·구, 상세 주소. 연락처 칸 이름은 "휴대폰 번호"로 바꿉니다.
3. 새 칸을 한국·일본 지원서 자동 작성에 연결합니다.
4. 로그인 상태에서는 이력서와 일본어판을 사용자별 DEK로 봉인한 서버 문서에 저장합니다.
   - 버전을 비교하고, 맞지 않으면 409로 충돌을 알립니다.
   - RLS를 적용하고, 탈퇴 시 키 파기로 함께 지웁니다.
5. 로그아웃 상태는 지금과 똑같이 동작합니다(같은 키, 같은 형식).
6. 로그인 전 브라우저 사본은 사용자가 명시적으로 동의해야 계정에 올립니다.
7. 새 인적 사항은 AI에 원문으로 가지 않습니다.
8. 정책·문서·ADR-0007을 갱신합니다.

**비목표**
- 받지 않는 정보: 성별, 사진, 주민등록번호, 병역, 장애·보훈, 가족, 혼인, 희망 연봉·근무지. 채용절차법 제4조의3과 민감정보 원칙 때문입니다.
- 첨부 파일 서버 업로드. 브라우저에만 둡니다.
- `<select>`형 생년월일·주소 칸 자동 작성. 텍스트 칸과 `type=date`만 지원합니다.
- 기술 스택·성향 항목. D 범위입니다.
- 서버 측 이력서 필드 검색, 실시간 다중 탭 동기화, 오프라인 변경을 새로고침 후까지 보존하는 기능.
- 기존 `vault.Profile`/`Experience` 모델 변경.
- 스크린샷 갱신.

---

## 3. 화면 설계

### 3.1 이름 바꾸기

모두 `t(ko,en)` 쌍으로 바꿉니다(그 컴포넌트가 `t()`를 쓰지 않으면 한국어만).

| 위치 | 바꿀 문구 |
|---|---|
| `app-sidebar.tsx` NAV | "이력서" / "Résumé" (아이콘 유지) |
| `writing-tabs.tsx` | "내 이력서" / "My résumé" |
| `dashboard/page.tsx` metadata | `title: "내 이력서"` |
| editor h1 | "내 이력서" |
| editor 설명 | "인적 사항과 학력·경력, 자기소개서를 한곳에 정리하고 지원서마다 골라 쓰세요." / "Keep your personal details, education, experience and statement in one place, then use them in each application." |
| `landing/header.tsx` | "내 이력서" |
| `app/page.tsx` 버튼 | "내 이력서 작성하기" |
| `form-assistant.tsx` | `:107` "내 이력서 탭에서 이력서를 먼저 작성하세요." / "Write your résumé in the My résumé tab first."<br>`:178` "내 이력서"<br>`:179-180` "저장한 이력서 사용 중", "아직 작성한 이력서가 없어요.", "이력서 편집", "이력서 작성"<br>`:189` "저장한 이력서를 사용해요." |
| `job-sites.tsx` | `:63` "내 이력서를 먼저 작성하세요."<br>`:181` "지원서에 사용할 이력서를 먼저 작성하세요."<br>`:182` "내 이력서 작성"<br>`:162` 0.7.0 → 0.8.0 |
| `connected-application.tsx` | `:125` "이력서를 먼저 작성하세요." / "Write your résumé first."<br>`:144` 0.7.0 → 0.8.0 |
| `system-settings.tsx:35` | "이력서와 문항 편집기에 적용돼요." / "Applies to your résumé and answer editors." |
| `guide/page.tsx` | 3.4절 참고 |
| `worker.js:115` | "Intro의 채용 사이트, 내 이력서 또는 채용 양식에 작성 화면을 여세요." |

(줄 번호는 main 기준 참고값입니다. 내용으로 찾으세요.)

**그대로 두는 것**
- "자소서형 예시", "자소서 문항", 랜딩의 "자소서 작성실"(`/applications` 작업실)
- `app/layout.tsx`의 제품 소개 문구, 푸시의 "자기소개서 초안", `sw.js` 주석
- 예시 양식의 "자기소개서 본문" 라벨
- `labels.body` "자기소개서 본문". 이력서 안의 자기소개서 글 칸 이름으로 쓰고, e2e가 이 라벨에 의존합니다.

### 3.2 `/dashboard` 내 이력서

**섹션 순서**: 인적 사항 → 학력 → 경력 → 프로젝트·활동 → 자기소개서.

| id | 이름(ko / en) | 아이콘 |
|---|---|---|
| `contact` | "인적 사항" / "Personal details" | 그대로 |
| `introduction` | "자기소개서" / "Personal statement" | 그대로 |

**인적 사항 섹션**
- 맨 위 안내(`p.section-note`): "지원서에 같은 칸이 있을 때만 자동으로 채워요. 모두 선택 항목이에요." / "Filled in only when an application has a matching field. Every item is optional."
- 3열 그리드(`.entry-fields`) 순서: name, nameEn, birthDate, phone, email, postcode.
- 그 아래 `fieldset.address-group`:
  - legend: "주소·거주지" / "Address and residence"
  - 안내: "‘거주지’ 칸에는 시·도와 시·군·구만, ‘주소’ 칸에는 상세 주소까지 넣어요." / "Residence fields get the province and district only; address fields get the full address."
  - 3열 그리드: region, city, addressDetail
  - `<datalist id="resume-regions">`에 `koreanRegions` 17개를 넣습니다.

| 키 | 라벨(ko / en) | 입력 | autoComplete | placeholder | 경고(비어 있지 않고 형식이 틀릴 때만) | 쓰는 곳 |
|---|---|---|---|---|---|---|
| name | 이름 / Name | text, max 100 | name | | | 성명·氏名, AI 마스킹 |
| nameEn | 영문 이름 / Name in English | text, max 100, `lang="en"` | off | Kim Jiwon | "영문으로 입력하세요. 예: Kim Jiwon" / "Use Latin letters, e.g. Kim Jiwon" | 영문 성명·ローマ字 |
| birthDate | 생년월일 / Date of birth | `type="date"`, `min="1900-01-01"` | bday | | "날짜를 확인하세요." / "Check the date." | 생년월일·生年月日 |
| phone | 휴대폰 번호 / Mobile number | `type="tel"`, inputMode tel, max 40 | tel | 010-1234-5678 | "전화번호 형식을 확인하세요. 예: 010-1234-5678" / "Check the number, e.g. 010-1234-5678" | 연락처·電話番号 |
| email | 이메일 / Email | `type="email"`, max 254 | email | | "이메일 형식을 확인하세요." / "Check the email address." | 이메일 |
| postcode | 우편번호 / Postal code | text, inputMode numeric, max 10 | postal-code | 08826 | "우편번호를 확인하세요. 예: 08826" / "Check the postal code, e.g. 08826" | 우편번호·郵便番号 |
| region | 시·도 / Province or metro city | text + `list`, max 60 | address-level1 | 예: 서울특별시 / e.g. Seoul | | 거주지·시/도·都道府県 |
| city | 시·군·구 / City or district | text, max 60 | address-level2 | 예: 관악구 / e.g. Gwanak-gu | | 거주지·市区町村 |
| addressDetail | 상세 주소 / Street address | text, max 200 | street-address | 예: 관악로 1, 302동 101호 / e.g. 1 Gwanak-ro, Unit 101 | | 상세주소·番地 |

경고는 값을 막지 않습니다. 입력값은 항상 저장합니다.

**`Field` 확장**
- 새 props: `autoComplete`, `inputMode`, `maxLength`, `list`, `lang`, `hint`, `problem?: string|false`, `softMax?: number`.
- `useId()`로 만든 hint id를 `aria-describedby`에 연결합니다.
- `problem`이 있거나 글자 수(`Array.from(value).length`)가 `softMax`를 넘으면 `aria-invalid`를 켜고 `<small class="field-hint" data-invalid>`에 문구를 보여 줍니다.
- 초과 문구: "{max}자까지 저장할 수 있어요. 지금 {n}자예요." / "Up to {max} characters can be saved (now {n})."
- 한 줄 칸에는 `maxLength = profileLimits[key]`를 붙입니다.
- 여러 줄 칸(body, motivation, 항목 action/result)에는 maxLength 대신 `softMax`를 씁니다. 붙여 넣은 글이 조용히 잘리지 않게 하려는 것입니다.
- 항목 입력칸 한도: title·role 200, period 100.

**한도와 첨부**
- 항목이 100개면 "경력 추가"·"프로젝트·활동 추가"를 막습니다(`maxEntries`).
- 링크가 20개면 `entry-evidence.tsx`의 "링크 추가"를 막습니다(`maxLinks`).
- 첨부 영역에 `<small>` 안내를 추가합니다: "첨부 파일은 이 브라우저에만 저장돼요." / "Attachments are saved in this browser only."

**상태**
- 화면 상태는 `useResumeRecord()`와 `useJapaneseVersion()`에서 계산합니다.
- 두 저장소 중 하나라도 `status==="loading"`이면 머리말 아래에 `<p role="status" class="resume-loading">`만 보여 줍니다: "이력서를 불러오는 중…" / "Loading your résumé…"
- 하나라도 `"error"`이면 머리말과 `ResumeSyncNotice`만 보여 줍니다. 편집 칸과 자동 작성 영역은 그리지 않습니다.
- 둘 다 ready일 때 나머지를 그립니다.
- 모든 훅은 조기 반환보다 앞에 둡니다.

**ready 직후 해시 스크롤**
- `useEffect(..., [ready])`에서 `location.hash`가 가리키는 요소로 `scrollIntoView()`하고, `tabIndex===-1`이면 `focus({preventScroll:true})`합니다.
- 이 effect 안에서는 setState를 하지 않습니다. `decodeURIComponent`는 try로 감쌉니다.
- 목적은 D가 쓰는 `/dashboard#entry-{id}` 지원입니다.

**저장 표시** (`span.index-save[role=status][data-state]`)

| 출처 / sync | 아이콘 | ko / en | data-state |
|---|---|---|---|
| local / saved | Check | 브라우저에 자동 저장 / Autosaves in this browser | ok |
| local / memory | CloudOff | 현재 탭에만 보관 중 / Available in this tab only | warn |
| server / saved | Check | 계정에 저장됨 / Saved to your account | ok |
| server / pending·saving | LoaderCircle | 저장 중… / Saving… | busy |
| server / offline | CloudOff | 저장 대기 중 / Waiting to save | warn |
| server / conflict | TriangleAlert | 저장 멈춤 · 충돌 / Paused · conflict | warn |
| server / signed-out | TriangleAlert | 저장 멈춤 · 다시 로그인 필요 / Paused · sign in again | warn |
| server / rejected | TriangleAlert | 저장하지 못함 / Not saved | warn |

CSS는 `warn`이면 `--color-over`, `busy`면 `--color-ink-soft`를 씁니다. 새 상태에 초록(grid) 색을 쓰지 마세요. (lucide 아이콘 이름은 설치된 lucide-react에서 export되는지 확인하고, 없으면 가장 가까운 이름을 쓰세요.)

**`components/resume-sync-notice.tsx`의 `ResumeSyncNotice`**
- 머리말 바로 아래에 둡니다. 로컬 모드에서는 아무것도 그리지 않습니다.
- 두 저장소를 보고, 아래 순서로 처음 해당하는 알림 하나만 보여 줍니다.
- 버튼은 기존 `.action-solid`와 `.text-action`을 씁니다.
- 되돌릴 수 없는 선택은 모두 `ConfirmationDialog destructive`로 한 번 더 확인합니다.

1. **불러오기 실패** (`status==="error"`, `role="alert"`)
   - "계정에 저장된 이력서를 불러오지 못했어요. 빈 이력서로 덮어쓰지 않도록 편집을 잠시 막았어요." / "We couldn't load the résumé saved to your account. Editing is paused so nothing gets overwritten."
   - 버튼 "다시 시도" / "Try again": 두 저장소의 `retry()`
2. **충돌** (`sync==="conflict"`, `role="alert"`)
   - 제목: "다른 기기나 탭에서 이력서가 먼저 바뀌었어요" / "Your résumé changed on another device or tab"
   - 본문: "이 화면에서 고친 내용은 아직 저장하지 않았어요. 어느 쪽을 남길지 고르세요." / "Your edits on this screen haven't been saved yet. Choose which version to keep."
   - "이 화면 내용으로 저장" / "Keep this screen's version" → 확인 창
     - "이 화면 내용으로 저장할까요?" / "다른 기기나 탭에서 바꾼 내용은 사라지고 지금 화면의 이력서가 계정에 저장돼요."
     - 확인하면 `resolveConflict("mine")`
   - "계정의 최신 내용 불러오기" / "Load the latest version" → 확인 창
     - "계정의 최신 내용을 불러올까요?" / "이 화면에서 저장하지 않은 변경은 사라져요."
     - 확인하면 `resolveConflict("theirs")`
   - `conflict`가 null이면(재조회 실패) "다시 시도"만 보여 줍니다.
3. **로그인 만료** (`sync==="signed-out"`, `role="alert"`)
   - "로그인이 만료돼 이력서를 저장하지 못했어요. 다시 로그인하면 이어서 저장해요. 그 전에 이 탭을 닫으면 저장하지 않은 변경은 사라져요." / "Your sign-in expired, so your résumé wasn't saved. Sign in again to keep saving. Closing this tab first discards unsaved edits."
   - 링크 "다시 로그인" → `/auth/login?next=%2Fdashboard`
4. **연결 끊김** (`sync==="offline"`, `role="status"`)
   - "연결이 끊겨 아직 저장하지 못했어요. 연결되면 자동으로 다시 저장해요." / "You're offline, so changes aren't saved yet. We'll retry automatically."
   - 버튼 "지금 다시 저장"
5. **서버 거부** (`sync==="rejected"`, `role="alert"`)
   - "서버가 이력서를 저장하지 않았어요. 아주 긴 항목이 있는지 확인하세요(자기소개서 본문 20,000자, 그 밖의 글 칸 4,000자까지)." / "The server didn't accept your résumé. Check for very long fields (statement up to 20,000 characters, other text fields up to 4,000)."
   - 버튼 "다시 저장"
6. **로그인 전 사본** (`localCopy`가 하나라도 있음, `section aria-labelledby`)
   - 제목(h2): "로그인 전에 이 브라우저에 쓴 이력서가 있어요" / "This browser has a résumé from before you signed in"
   - 요약: "이 브라우저 사본: {이름 또는 ‘이름 없음’} · 경험 {n}개{ · 일본어판 포함}". n은 `entries.filter(hasEntry).length`입니다.
   - **계정 이력서가 비었을 때** (`!hasResumeContent(record)`)
     - 본문: "계정에 올리면 다른 기기에서도 이어서 쓸 수 있어요. 올리면 이 브라우저의 사본은 지워요."
     - 주 버튼 "계정에 올리기" / "Upload to account". 이 클릭이 동의입니다.
   - **계정에 이미 이력서가 있을 때**
     - 본문: "계정에도 이력서가 있어요. 이 브라우저 사본으로 계정의 이력서를 바꾸거나, 사본을 지울 수 있어요. 고르기 전까지는 계정의 이력서를 보여 줘요."
     - 주 버튼 "이 브라우저 사본으로 바꾸기" → 확인 창 "계정의 이력서를 바꿀까요?" / "계정에 저장된 이력서가 이 브라우저 사본으로 바뀌고, 되돌릴 수 없어요."
   - 보조 버튼 "브라우저 사본 지우기" → 확인 창 "이 브라우저의 사본을 지울까요?" / "계정에 저장된 이력서는 그대로예요. 지운 사본은 되돌릴 수 없어요."
   - 동작: 사본이 있는 저장소마다 `importLocal()`, 또는 `discardLocal()`을 부릅니다.
   - 실패(`role="alert"`): "올리지 못했어요. 이 브라우저의 사본은 그대로 있어요. 잠시 후 다시 시도하세요."
   - 처리 중에는 버튼을 비활성화합니다.

C와 D도 저장하는 화면에서 이 컴포넌트를 그대로 가져다 쓸 수 있습니다.

### 3.3 일본어판

**`japanese-resume.tsx`**
- 연락처 안내를 바꿉니다: "영문 이름·생년월일·휴대폰 번호·이메일·주소·링크는 한국어 원본 값을 그대로 써요. 이름 읽기(フリガナ)는 AI를 쓰지 않고 이 기기에서 제안해요." / "English name, date of birth, phone, email, address and links come from the Korean original. The name reading (furigana) is suggested on this device without AI."
- 상태 줄의 " · 현재 탭에만 보관 중"은 `sync==="memory"`일 때 보여 줍니다.
- 섹션 순서는 바꾸지 않습니다.

**`ConversionConsent` 설명**: "자기소개·경험 등 {count}개 항목을 AI 서버로 보내 일본 채용 서류에 맞는 일본어로 옮겨요. 이름·연락처·주소 같은 인적 사항은 가린 채 보내고, 결과는 계정의 일본어판에 저장돼요. 이름 읽기(フリガナ)는 이 기기에서 제안해요. 제출하기 전에 꼭 확인하세요." 영어 문구도 같은 뜻으로 맞춥니다. (로그아웃 상태에서는 번역 자체가 로그인을 요구하므로 "계정의 일본어판"이 맞습니다.)

**`AutofillConsent`**: " 번역할 글은 이름·연락처·주소 같은 인적 사항을 가린 채 AI 서버로 보내요."

### 3.4 그 밖의 화면

**사이드바 `SealNote`** (`useSession()`)
- 로그인: "이력서는 계정에 암호화해 저장돼요." / "Your résumé is saved to your account, encrypted."
- 그 밖: "이력서는 이 브라우저에 보관돼요." / "Your résumé is saved in this browser."

**`account-settings.tsx`**
- 안내 문구: "이력서(일본어판 포함)는 계정에 암호화해 저장돼 다른 기기에서도 이어서 쓸 수 있어요. 첨부 파일은 이 브라우저에만 있어요."
- `signOut(force=false)`: `force`가 아니고 `!(await flushAllDocs())`이면 확인 창을 띄웁니다.
  - 제목: "저장하지 않은 변경이 있어요"
  - 설명: "이력서의 마지막 변경을 계정에 저장하지 못했어요. 지금 로그아웃하면 이 변경은 사라져요."
  - 확인: "변경을 버리고 로그아웃" → `signOut(true)`

**`job-sites.tsx`**: `status==="ready" && !hasResume`일 때만 빈 상태 안내를 보여 줍니다.

**`form-assistant.tsx`**
- 원본 안내 줄은 loading이면 "불러오는 중…" / "Loading…"을 보여 줍니다.
- "사용할 이력" 목록에서 프로필 키 뒤에 두 항목을 추가합니다:
  - `{value:"address"}` "주소 전체" / "Full address"
  - `{value:"residence"}` "거주지(시·도 시·군·구)" / "Residence (province, district)"

**가이드**
- 1단계 본문: "인적 사항(이름·연락처·주소), 학교, 회사와 직무를 적고 내가 한 일과 그 결과를 나눠 기록하세요. 저장한 이력서는 다음 지원에서도 다시 쓸 수 있고, 로그인하면 다른 기기에서도 이어서 쓸 수 있어요."
- 1단계 링크: "내 이력서 작성하기"
- 4단계: "내 이력서에서 공고를 고르고…"
- FAQ 질문: "내 이력서와 샘플 자소서는 어디에 저장되나요?"
- FAQ 답: "로그인하지 않으면 이력서와 시스템 설정이 이 브라우저에만 남아요. 로그인하면 이력서를 계정에 암호화해 저장해 다른 기기에서도 이어서 쓸 수 있어요. 첨부 파일은 항상 이 브라우저에만 있어요. 샘플 자소서 작성실의 편집 내용은 새로고침하면 초기화돼요."

**`settings/security/page.tsx` PROTECTIONS**
- [0]: "이력서(인적 사항 포함), 경험, 자소서, 지원한 회사 이름은 회원마다 다른 키로 암호화돼요. 데이터베이스가 통째로 유출돼도 읽을 수 없어요."
- [1]: "AI로 보낼 때 이름, 전화번호, 이메일, 주소, 생년월일은 자리표시로 바꿔 보내고, 돌아온 글에서 다시 채워 넣어요."

**정책** (`policy-page.tsx`, 영어도 같은 뜻으로)
- 머리말: "intro · 2026년 12월 6일 적용".
- 이용약관
  - "서비스 이용": "intro에서 이력서(인적 사항·학력·경력·자기소개서)를 작성하고, 연결한 채용 사이트의 양식에 맞춰 입력할 내용을 준비할 수 있습니다."
  - "원본 보관"은 제목을 "이력서 보관" / "Keeping your résumé"로 바꿉니다. 본문: "로그인하지 않으면 이력서를 작성한 브라우저에만 저장합니다. 기기를 바꾸거나 사이트 데이터를 지우기 전에 로그인해 계정으로 옮기거나 따로 복사해 두세요. 로그인하면 이력서를 계정에 암호화해 저장하며, 첨부 파일은 계속 이 브라우저에만 둡니다."
- 개인정보처리방침
  - "저장하는 항목과 목적": "이력서에 직접 입력한 인적 사항(이름·영문 이름·생년월일·휴대폰 번호·이메일·주소), 학력, 경력·프로젝트, 자기소개서 본문과 지원 동기, 일본어판은 채용 사이트 지원서를 채우는 데만 씁니다. 모든 항목은 선택이며 지원서에 같은 칸이 있을 때만 사용합니다. 로그인하지 않으면 이 브라우저의 사이트 저장소에만, 로그인하면 아래 ‘회원 계정’처럼 서버에 암호화해 보관합니다. 경험별 첨부 파일은 로그인 여부와 관계없이 이 브라우저에만 보관하며 채용 사이트에 첨부할 때는 직접 선택합니다. 언어·배경·알림·작성 환경 선택도 이 브라우저에 저장합니다. 주민등록번호, 사진, 가족 사항, 건강 정보는 받지 않습니다."
  - "회원 계정": 기존 "이력서와 첨부 파일은 로그인해도…" 문장을 다음으로 바꿉니다. "로그인한 동안 작성한 이력서(일본어판 포함)는 서비스 제공을 위해 서버에 저장하며, 회원마다 다른 키로 암호화하고 관리자 화면에는 내용을 표시하지 않습니다. 로그인 전에 이 브라우저에 쓴 이력서는 동의한 경우에만 계정으로 옮기고, 옮긴 뒤에는 이 브라우저의 사본을 지웁니다. 로그인한 동안 쓴 이력서는 이 브라우저에 따로 저장하지 않아 로그아웃하면 보이지 않습니다. 첨부 파일은 서버로 보내지 않습니다."
  - "AI 일본어 변환": "이름·영문 이름·이메일·전화번호·주소·생년월일 등 인적 사항은 가린 채 보내고 서버에서 되돌립니다." / "인적 사항 칸은 번역하지 않고 원본 값을 씁니다." / "옮긴 글은 계정의 일본어판에 암호화해 저장합니다(로그인하지 않았다면 이 브라우저에 저장합니다)."
  - "탈퇴": "계정에 저장한 이력서와 일본어판도 이때 함께 지웁니다." 문장을 추가합니다.
  - "보관 기간과 삭제": "계정에 저장한 이력서는 고치거나 탈퇴할 때까지 보관하고, 탈퇴하면 바로 지웁니다. 이 브라우저에 저장한 이력서·첨부 파일과 설정은 직접 지우거나 브라우저의 사이트 데이터를 지울 때까지 남습니다. 이력서는 ‘내 이력서’에서 고치세요. 외부 채용 사이트에 이미 입력한 내용은 해당 사이트에서 따로 수정하거나 삭제해야 합니다."

---

## 4. 데이터·API 설계

### 4.1 프로필 (`lib/resume.ts`)

**`labels` 순서**: name, nameEn, kana, birthDate, phone, email, postcode, region, city, addressDetail, school, major, body, motivation, portfolio, project, period, company, role, action, result.
- 새 라벨: nameEn ["영문 이름","Name in English"], birthDate ["생년월일","Date of birth"], postcode ["우편번호","Postal code"], region ["시·도","Province or metro city"], city ["시·군·구","City or district"], addressDetail ["상세 주소","Street address"].
- phone 라벨은 ["휴대폰 번호","Mobile number"]로 바꿉니다.
- `empty`에 새 키 6개를 ""로 넣습니다.

**새 export**
- `profileLimits: Record<ProfileKey, number>`: body 20000, motivation·action·result 4000, portfolio 2000, email 254, school·major·project·company·role·addressDetail 200, name·nameEn·kana·period 100, region·city 60, phone 40, postcode·birthDate 10
- `koreanRegions`: 서울특별시, 부산광역시, 대구광역시, 인천광역시, 광주광역시, 대전광역시, 울산광역시, 세종특별자치시, 경기도, 강원특별자치도, 충청북도, 충청남도, 전북특별자치도, 전라남도, 경상북도, 경상남도, 제주특별자치도
- `residence(p)` = region·city를 trim해 빈 값 빼고 공백으로 잇습니다.
- `fullAddress(p)` = region·city·addressDetail을 같은 방식으로 잇습니다. postcode는 넣지 않습니다.
- 검사 함수는 모두 순수 함수이고, 빈 값이면 false입니다. Date를 쓰지 않습니다.
  - `phoneProblem`: `^\+?[\d\s\-().]+$`에 맞지 않거나 숫자가 9~15개가 아니면 true
  - `emailProblem`: `^[^\s@]+@[^\s@]+\.[^\s@]+$`에 맞지 않으면 true
  - `postcodeProblem`: `^(?:\d{5}|\d{3}-?\d{4})$`에 맞지 않으면 true
  - `birthDateProblem`: `^\d{4}-\d{2}-\d{2}$`, 1900년 이후, 월별 일수(윤년 계산 포함)를 어기면 true
  - `nameEnProblem`: `/[^ -ɏ]/`(라틴 문자 범위 밖 글자)가 있으면 true

**`lib/experiences.ts`**
- `readRecord`에서 링크를 `{id,url}`로만 정리합니다. 남는 속성이 있으면 서버 검증의 `extra="forbid"`에 걸립니다.
- `export const maxEntries = 100, maxLinks = 20`
- 저장 키와 JSON 형식은 그대로입니다.

### 4.2 저장 위치

| 데이터 | 로그아웃 | 로그인 |
|---|---|---|
| 이력서 원본 | localStorage `intro.resume.source.v1` | 서버 `ResumeDocument(kind="source")`. 화면은 메모리에만 두고 브라우저에 쓰지 않습니다. |
| 일본어판 | `intro.resume.ja.v1` | `ResumeDocument(kind="ja")` |
| 첨부 파일 | IndexedDB | IndexedDB(변경 없음) |
| 로그인 전 사본 | — | 기존 키에 남겨 두고, 동의하면 올린 뒤 지웁니다. |

서버 `data`는 localStorage 값과 같은 JSON입니다. 원본은 평평한 프로필 키에 `entries`, 일본어판은 `{profile, entries, sources}`입니다. 그래서 기존 `readRecord`/`serializeRecord`/`parseJapanese`/`serializeJapanese`를 그대로 씁니다.

### 4.3 서버 모델 결정

`vault/models.py`:
```python
class ResumeDocument(OwnedModel):
    SEAL_NAMESPACE = "vault.resume"
    class Kind(models.TextChoices):
        SOURCE = "source", "한국어 원본"
        JA = "ja", "일본어판"
    kind = models.CharField(max_length=16, choices=Kind.choices)
    version = models.PositiveIntegerField(default=1)
    data_ct = models.BinaryField(editable=False)
    data = SealedJSON("data_ct")
    class Meta(OwnedModel.Meta):
        constraints = [models.UniqueConstraint(fields=["owner", "kind"], name="vault_resume_owner_kind")]
```
(실제 `OwnedModel`/`SealedJSON`/`SEAL_NAMESPACE` 사용법은 `vault/models.py`의 기존 `Profile`과 `security/sealed.py`를 보고 똑같이 맞추세요. `updated_at` 필드가 `OwnedModel`에 없으면 `updated_at = models.DateTimeField(auto_now=True)`를 추가합니다.)

**문서 하나로 봉인한 이유** (정규화한 Profile+Experience 행과 비교)
- 에디터와 로컬 저장이 이미 문서 단위입니다.
- 항목 id(D가 링크에 씀)를 바꾸지 않고 보관할 수 있습니다.
- 버전 하나로 낙관적 동시성을 처리할 수 있습니다. 행별 버전, 정렬, id 매핑이 필요 없습니다.
- AAD가 `vault.resume|data|owner|row`에 묶이므로 행·사용자 사이에서 암호문을 옮길 수 없습니다.
- RLS, 키 파기, 내보내기 경로를 그대로 탑니다.
- D의 `BankDocument`와 같은 방식입니다.

**감수할 점**
- 필드 단위로 서버에서 검색할 수 없습니다(필요 없음).
- 저장할 때마다 문서 전체를 씁니다. 디바운스와 512 KiB 한도로 완화합니다.
- `kind` 열은 평문입니다. 비밀이 아니고, 문서 형식 검증으로 엉뚱한 kind 데이터가 쓰여도 막힙니다.

기존 `vault.Profile`은 손대지 않습니다(예약 모델로 둡니다). 관리자 화면에는 등록하지 않습니다.

**마이그레이션**
- `0003_resume_document.py`: `DJANGO_SETTINGS_MODULE=config.settings_test uv run python manage.py makemigrations vault --name resume_document` (실제 번호는 기존 vault 마이그레이션 다음 번호)
- `0004_resume_document_rls.py`: 직접 씁니다(모양은 `vault/0002`와 `notify/0002`를 따름).
  ```python
  dependencies = [("vault", "0003_resume_document")]
  operations = [enable_owner_rls("vault_resumedocument")]
  ```

### 4.4 API

라우터는 `vault/api.py`이고, 인증·CSRF·RLS는 기존 vault 라우터가 쓰는 인증(`OwnerSessionAuth` 등 실제 이름 확인)이 처리합니다. kind는 `source`와 `ja`이고, 그 밖은 404입니다.

**요청 헤더 `X-Intro-Owner`** (선택)
- 값은 클라이언트가 아는 세션 사용자 id(`session.user.id`)입니다.
- 있는데 `str(request.user.pk)`와 다르면 `401 {"detail":"owner_mismatch"}`을 돌려주고 쓰지 않습니다.
- 다른 탭에서 다른 계정으로 로그인했을 때 남의 계정에 쓰는 것을 막습니다.

**`GET /api/v1/vault/resume/{kind}`** → 200 `{"kind":"source","version":3,"data":{…},"updated_at":"ISO"}`
- 문서가 없으면 `{"kind":…, "version":0, "data":null, "updated_at":null}`입니다. 404는 쓰지 않습니다. API가 없는 배포의 404와 헷갈리지 않게 하려는 것입니다.

**`PUT /api/v1/vault/resume/{kind}`**, 본문 `{"version": int≥0, "data": object}` → 200, 응답은 GET과 같은 형태입니다.

| 조건 | 결과 |
|---|---|
| 요청 본문 > 512 KiB | 413 "이력서가 너무 커요." |
| 문서 검증 실패 | 422 "이력서 형식이 올바르지 않아요." (입력값을 메시지에 넣지 않음) |
| 사용자별 1분 120회 초과 (`common.ratelimit.hit(f"resume:{pk}", limit=120, window_seconds=60)` — 실제 함수 이름·시그니처 확인) | 429 |

처리 순서:
1. `select_for_update().filter(kind=…).first()`로 행을 잠급니다.
2. 행이 없으면 `version==0`일 때만 `transaction.atomic()` 안에서 `version=1`로 만듭니다. `IntegrityError`는 409입니다.
3. 행이 있으면 `version`이 같아야 합니다. 다르면 409 `{"detail":"version_conflict"}`입니다.
4. 갱신은 `data`를 넣고 `version+=1` 한 뒤 `save(update_fields=["data_ct","version","updated_at"])`입니다.

삭제 엔드포인트는 만들지 않습니다(탈퇴가 처리합니다).

### 4.5 문서 검증 (`vault/resume.py`)

순수 pydantic `BaseModel`을 쓰고, 모든 모델에 `ConfigDict(extra="forbid")`를 둡니다.

**source**
- 문자열 기본값은 ""이고, 최대 길이는 `profileLimits`와 같습니다.
- `birthDate`는 `pattern r"^(?:\d{4}-\d{2}-\d{2})?$"`에 `field_validator`(`date.fromisoformat`, 1900년 이후)를 더합니다. 미래 날짜는 거부하지 않습니다. 필드 하나 때문에 저장 전체가 막히지 않게 하려는 것입니다.
- `entries`는 100개 이하입니다.
  - `id` 1~100자, `kind: Literal["career","project"]`
  - title·role 200, period 100, action·result 4000
  - `links` 20개 이하, 각 `{id 1–100, url ≤2000}`
- 저장할 때는 `model_dump()`로 정규화합니다.
- 주의: 실제 `serializeRecord`가 쓰는 JSON 키(평평한 프로필 키 + `entries` + 항목 필드)를 먼저 확인하고, 그 키를 모두 허용하세요. 웹이 정상적으로 만든 문서가 422가 되면 안 됩니다(테스트로 확인).

**ja**
- `profile`: body ≤30000, motivation ≤8000, school·major·name·kana ≤400. 모두 `str|None`입니다.
- `entries`: dict 500개 이하. 키 1~100자, title·role·period ≤400, action·result ≤8000입니다.
- `sources`: dict 5000개 이하. 키 ≤160자, 값은 `^[0-9a-f]{8}$`입니다.
- 저장할 때는 `model_dump(exclude_none=True)`를 씁니다.
- 번역 글이 원문보다 길 수 있어서 한도를 원본보다 크게 잡았습니다. 지난 항목의 일본어도 남기 때문에 개수도 넉넉하게 잡았습니다.
- 주의: 실제 `serializeJapanese` 결과의 키를 먼저 확인하고 그 형태를 그대로 허용하세요.

**함수**: `clean_document(kind, data) -> dict`는 `ValidationError`가 나면 `HttpError(422)`를 던집니다.

### 4.6 감사·내보내기·삭제

**감사**
- `vault.resume.create`: 매번 남깁니다. meta는 `{"kind"}`입니다.
- `vault.resume.update`: `cache.add(f"audit:resume:{pk}:{kind}", 1, 600)`이 True일 때만 남깁니다. 자동 저장 때문에 사용자·문서당 10분에 한 번입니다. meta는 `{"kind","version"}`이고 본문은 넣지 않습니다.

**내보내기** (`accounts/api.py`의 `export_my_data`): `"resume"`(source data 또는 null)와 `"resume_ja"`를 추가합니다.

**삭제**: `DELETE /me`의 `vault.shred` → `user.delete()` cascade 경로로 이미 지워집니다. 테스트로 확인합니다.

### 4.7 클라이언트 동기화 엔진

**`src/lib/doc-sync.ts`**: 다른 모듈을 import하지 않고 노드 테스트 대상입니다. `enum`, `namespace`, 생성자 매개변수 속성은 쓰지 않습니다.
```ts
export type SessionInfo = {status:"loading"} | {status:"local"} | {status:"user"; id:string};
export type SessionSource = {get(): SessionInfo; subscribe(listener: () => void): () => void};
export type LocalStorageLike = { read(key: string): string|null; write(key: string, raw: string|null): boolean; subscribe(key: string, listener: () => void): () => void };
export type ServerDoc = {version: number; data: unknown};
export type FailureKind = "conflict" | "auth" | "offline" | "rejected";
export class SyncFailure extends Error { kind: FailureKind; constructor(kind: FailureKind) { super(kind); this.kind = kind; } }
export type Transport = { load(owner: string): Promise<ServerDoc>; save(owner: string, version: number, data: unknown): Promise<ServerDoc> };
export type SyncState = "saved"|"memory"|"pending"|"saving"|"offline"|"conflict"|"signed-out"|"rejected";
export type DocSnapshot<T> = { value: T; source: "local"|"server"; status: "loading"|"ready"|"error"; sync: SyncState;
  version: number; conflict: {version: number; value: T} | null; localCopy: T | null };
export type DocCodec<T> = { parse(raw: string|null): T; serialize(value: T): string|null };
export type DocStoreOptions<T> = DocCodec<T> & { localKey: string; transport: Transport; storage: LocalStorageLike; session: SessionSource;
  debounceMs?: number /*1000*/; maxWaitMs?: number /*5000*/; retryDelays?: number[] /*[2000,5000,15000,30000,60000]*/;
  schedule?: (run: () => void, ms: number) => () => void /* setTimeout, 취소 함수 반환 */ };
export type DocStore<T> = { subscribe(l: () => void): () => void; getSnapshot(): DocSnapshot<T>; getServerSnapshot(): DocSnapshot<T>;
  change(next: T | ((current: T) => T)): void; flush(): Promise<boolean>; retry(): void; refresh(): Promise<void>;
  resolveConflict(keep: "mine"|"theirs"): Promise<void>; importLocal(): Promise<boolean>; discardLocal(): void; hasUnsavedChanges(): boolean };
export function createDocStore<T>(options: DocStoreOptions<T>): DocStore<T>;
```
(생성자에서 `this.kind = kind`로 대입하는 것은 괜찮습니다. 금지된 것은 `constructor(public kind)` 같은 매개변수 속성입니다.)

**규칙**
- **스냅샷**
  - 바뀔 때만 새 객체로 교체합니다. 그래야 `getSnapshot`이 같은 참조를 돌려줍니다.
  - 초기값과 `getServerSnapshot`은 `{value: parse(null), source:"local", status:"loading", sync:"saved", version:0, conflict:null, localCopy:null}` 상수입니다.
  - 변환식: `toData(v) = JSON.parse(serialize(v) ?? "{}")`, `fromData(d) = parse(d == null ? null : JSON.stringify(d))`.
- **구독 시작**: 첫 `subscribe` 때 세션·저장소 구독을 한 번만 시작하고, 바로 `onSession()`을 부릅니다.
- **세션 → 모드**
  - `loading`: 아무것도 하지 않습니다. 편집도 받지 않습니다.
  - `local`: 로컬 모드로 들어갑니다. 읽기는 `volatile ?? storage.read`이고, `status:"ready"`, `sync`는 `volatile`이 있으면 "memory", 아니면 "saved"입니다.
  - `user(id)`
    - 같은 사용자이고 `sync==="signed-out"`이면 `save()`만 다시 합니다.
    - 다른 사용자이거나 처음이면 `generation++`, 타이머 취소, `dirty=false`, 상태를 `{source:"server", status:"loading", value: parse(null)}`로 둡니다.
    - 이어서 `load(id)`를 부릅니다. 성공하면 `ready/saved`, 버전, `localCopy`를 채웁니다(`storage.read(localKey)`가 있으면 parse). 실패하면 `status:"error"`입니다.
    - 비동기 결과는 `generation`이 같을 때만 반영합니다.
- **`change`**
  - `status!=="ready"`이면 무시합니다. 그래서 불러오기에 실패한 뒤에는 저장하지 않습니다.
  - 로컬 모드: `serialize` 후 `write`합니다. 실패하면 `volatile=raw`, `sync="memory"`이고, 성공하면 `volatile=undefined`입니다.
  - 서버 모드: `dirty=true`. conflict나 signed-out이 아니면 `sync="pending"`으로 두고 예약합니다. 대기 시간은 `min(debounceMs, 첫 변경 시각 + maxWaitMs − now)`입니다(시각은 `Date.now()` — 렌더 중이 아닌 이벤트 처리 중이므로 괜찮습니다).
- **`save`**
  - 진행 중인 요청이 있으면 끝날 때까지 기다립니다.
  - 서버 모드이고, ready이고, dirty이고, conflict가 아닐 때만 보냅니다.
  - `saving` 상태에서 `transport.save(user, version, toData(value))`를 부릅니다.
  - 성공하면 `version`을 갱신합니다. 보낸 값과 현재 값이 같으면 `dirty=false`, `saved`이고, 다르면 다시 예약합니다.
  - 실패 처리:

    | 종류 | 처리 |
    |---|---|
    | conflict | `sync="conflict"`, 이어서 `load`. 성공하면 `conflict={version, value}`, 실패하면 null |
    | auth | `"signed-out"` |
    | rejected | `"rejected"`. 자동 재시도는 없고 다음 변경 때 다시 저장 |
    | offline | `"offline"`, `retryDelays`에 따라 재시도 예약 |

- **`flush()`**: 서버 모드에서 dirty이면 지금 `save()`하고 `!dirty`를 돌려줍니다. 로컬 모드는 true입니다.
- **`retry()`**
  - error 상태면 다시 불러옵니다.
  - conflict 상태에서 `conflict`가 없으면 다시 조회합니다.
  - dirty면 저장합니다.
- **`refresh()`**: 서버 모드이고 ready·saved이며 dirty가 아니고 진행 중인 요청이 없으면 `load`합니다. 서버 버전이 더 크면 그 값을 받습니다. offline이면 `retry()`입니다.
- **`resolveConflict`**
  - `"theirs"`: `value·version = conflict`, `dirty=false`, `saved`
  - `"mine"`: `version = conflict.version`, `conflict=null`, `dirty=true`, 이어서 `save()`
- **`importLocal()`**
  - 서버 모드, ready, conflict 아님일 때만 동작합니다. 먼저 `flush()`하고, 실패하면 false입니다.
  - 로컬 사본을 `save(user, 현재 version, toData(local))`로 올립니다.
  - 성공하면 `storage.write(localKey, null)` 후 값·버전을 바꾸고 `localCopy=null`, true를 돌려줍니다.
  - 실패하면 로컬 사본을 지우지 않고 false를 돌려줍니다. conflict면 다시 불러옵니다.
- **`discardLocal()`**: `write(localKey, null)`, `localCopy=null`
- **저장소 이벤트**
  - 로컬 모드: `volatile=undefined` 후 다시 읽습니다.
  - 서버 모드: `localCopy`만 다시 계산합니다.

**`src/lib/doc-store.ts`** ("use client", D도 재사용)
- `browserStorage`
  - try/catch로 감싼 localStorage입니다.
  - `subscribe`는 `storage` 이벤트(`e.key===key || e.key===null`)와 `intro-resume-changed`를 듣습니다. `clearLocalData`가 이 이벤트를 보냅니다.
- `browserSession`
  - `getSessionState()`를 SessionInfo로 바꿉니다. authenticated는 `{status:"user", id: user.id}`, unavailable과 anonymous는 `{status:"local"}`, 그 밖(loading)은 `{status:"loading"}`입니다.
  - 구독은 `subscribeSession`으로 합니다.
- `apiTransport(endpoint)`
  - `api(endpoint, {headers:{"X-Intro-Owner": owner}})`, PUT은 `{method:"PUT", headers, body: JSON.stringify({version,data})}`입니다. (`lib/api.ts`의 실제 시그니처를 확인해 맞추세요.)
  - 응답을 `{version:number, data}`로 확인합니다.
  - 오류 매핑: `ApiError`가 아님 → offline, 409 → conflict, 401/403 → auth, 400/404/413/422 → rejected, 그 밖(429, 5xx) → offline.
- `export function createBrowserDocStore<T>(o: DocCodec<T> & {localKey: string; endpoint: string}): DocStore<T>`
  - 만든 저장소를 레지스트리에 등록하고, `typeof window !== "undefined"`일 때 한 번만 페이지 훅을 겁니다.
  - `beforeunload`: `hasUnsavedDocs()`이면 `preventDefault()`
  - `visibilitychange`: hidden이면 `flush()`, visible이면 `refresh()`
  - `online`: `retry()`
- `useDocSnapshot(store)`: `useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot)`
- `flushAllDocs(): Promise<boolean>`, `hasUnsavedDocs(): boolean`

**`src/lib/resume-store.ts`** ("use client")
- `resumeStore = createBrowserDocStore({localKey: storageKey, endpoint: "/vault/resume/source", parse: readRecord, serialize: serializeRecord})`
- `japaneseStore`: `japaneseStorageKey`, `"/vault/resume/ja"`, `parseJapanese`, `serializeJapanese`
- `useResumeRecord(): {record, source, status, sync, save}`. `save`는 `resumeStore.change`이고 값과 함수 둘 다 받습니다.
- `useJapaneseVersion(): {version, source, status, sync, save}`
- `useResumeSnapshot()`, `useJapaneseSnapshot()`
- `updateProfile(key, value)`
- `changeJapanese(update): JapaneseVersion`: `next = update(snapshot.value)`를 계산해 `change(next)`하고 next를 돌려줍니다. 저장소가 거부해도 호출한 쪽은 번역 결과를 씁니다.
- (기존 `use-resume.ts`/`use-japanese.ts`가 export하던 함수·상수 중 다른 파일이 쓰는 것이 있으면 같은 이름으로 resume-store에서 제공해 호출 쪽 변경을 줄이세요.)

**`components/auth/use-session.ts`**: 내부 `subscribe`를 `export function subscribeSession`으로 바꾸고, `export function getSessionState()`를 추가합니다. `useSession`은 이 둘을 씁니다.

**동의·로그아웃 규칙**
- 업로드는 사용자가 버튼을 눌러야만 일어납니다(3.2의 6번 알림).
- 서버 모드에서는 이력서를 브라우저에 쓰지 않습니다. 그래서 로그아웃하면 이 브라우저에 이력서가 남지 않습니다. 단, 사용자가 남긴 로그인 전 사본은 예외입니다.
- 저장하지 못한 변경은 `beforeunload` 경고, 로그아웃 확인 창, 알림 1~5번으로 드러납니다. 조용히 사라지지 않습니다.
- 세션 만료나 실패를 이유로 엔진이 모드를 바꾸지 않습니다. 세션 저장소만 따라갑니다.

### 4.8 AI 마스킹

`vault/resume.py`의 `known_pii(user) -> list[tuple[str,str]]`
- 사용자 문서 두 개를 복호화합니다. `SealError`가 나면 그 문서는 건너뜁니다.
- 넣는 값:

  | 문서 | 키 | 라벨 |
  |---|---|---|
  | source | name | NAME |
  | source | nameEn | NAME_EN |
  | source | kana | NAME_KANA |
  | source | email | EMAIL |
  | source | phone | PHONE |
  | source | `full_address(p)`, addressDetail | ADDRESS |
  | source | birthDate의 6가지 형식(`1999-03-02`, `1999.03.02`, `1999/03/02`, `19990302`, `1999년 3월 2일`, `1999年3月2日`) | BIRTH |
  | ja | profile.name | NAME |
  | ja | profile.kana | NAME_KANA |

- trim하고, 2자 미만은 빼고, 중복을 없앱니다. region·city 단독 값은 넣지 않습니다(너무 일반적이라 글이 망가집니다).

호출하는 곳:
- **번역** (`ai/views.py`): `known = await sync_to_async(_known_for)(user)`. `_known_for`는 `with owner_scope(user.pk): return known_pii(user)`입니다(실제 RLS 컨텍스트 함수 이름 확인).
  - `translate_items(..., known=known)`로 넘기고, `build_user_prompt(group, entities)`의 entities는 `[("NAME", name)]`에 known을 더한 것입니다.
  - 복원 규칙은 그대로입니다. NAME은 `name_ja`로, 나머지는 원문으로 되돌립니다.
- **초안 생성** (`applications/stream.py` `_load_context`): `GenerationContext(..., known_entities=known_pii(user))` (기존 Profile 기반 이름 마스킹과 합칩니다)
- **클라이언트**: `useJapaneseConversion.convert()` 시작에서 `await resumeStore.flush()`를 불러 서버가 최신 인적 사항을 알게 합니다.
- 새 칸은 `translationFields`에 없으므로 번역 항목으로 보내지 않습니다. 테스트로 고정합니다.
- (`textrules.mask_pii`가 받는 known 엔티티 형식과 라벨 제약을 실제 코드에서 확인하세요. 라벨 문자열이 제한되면 허용되는 라벨로 맞춥니다.)

### 4.9 자동 작성 매핑

**`public/bridge/form.js`**
- 선택자에 `input[type="date"]`를 추가합니다.
- `type==="date"`인데 종류가 `birthDate`가 아니면 건너뜁니다.
- `birthDate` 칸에는 `format`을 붙여 read 응답에 포함합니다(아래 `birthFormat`).
- 규칙(`i` 플래그, 앵커 고정):
  - `["name", …]` 바로 앞에 nameEn을 넣습니다.
  - `phone` 바로 뒤에 나머지를 이 순서로 넣습니다.
```js
["nameEn", /^(?:영문\s*(?:이름|성명|명)|(?:이름|성명)\s*[(（]\s*영문\s*[)）]|english\s*name|name\s*(?:in\s*english|[(（]\s*english\s*[)）])|ローマ字(?:氏名|表記)?|(?:氏名|お名前)\s*[(（]\s*(?:ローマ字|英字|英語|アルファベット)\s*[)）]|英字氏名|英文氏名)$/i],
["birthDate", /^(?:생년월일|생일|출생일|date\s*of\s*birth|birth\s*date|birthday|dob|生年月日|誕生日)$/i],
["postcode", /^(?:우편\s*번호|postal\s*code|zip(?:\s*code)?|post\s*code|郵便番号|〒)$/i],
["addressDetail", /^(?:상세\s*주소|나머지\s*주소|주소\s*[(（]\s*상세\s*[)）]|address\s*line\s*2|番地(?:・建物名)?|番地以降|建物名(?:・部屋番号)?|住所\s*2)$/i],
["region", /^(?:시\s*[\/·・]\s*도|광역\s*시\s*[\/·・]\s*도|state|province|state\s*\/\s*province|prefecture|都道府県)$/i],
["city", /^(?:시\s*[\/·・]\s*군\s*[\/·・]\s*구|시군구|city|市区町村|市町村|市区郡)$/i],
["residence", /^(?:거주지|현\s*거주지|거주\s*지역|현재\s*거주지|residence|place\s*of\s*residence|居住地|お住まいの地域)$/i],
["address", /^(?:주소|현\s*주소|자택\s*주소|집\s*주소|거주지\s*주소|address|home\s*address|current\s*address|住所|現住所|現在の住所|ご住所)$/i],
```
- 위 규칙은 Node로 확인했습니다. "이메일 주소"는 email, "홈페이지 주소"는 어느 규칙에도 걸리지 않고, "거주지 주소"는 address, "주소(상세)"는 addressDetail로 판정됩니다. (실제 `rules` 배열의 순서와 매칭 방식을 보고, 위 판정 결과가 그대로 나오는지 확인하세요.)
- `birthFormat(node, label)`
  - `node.type==="date"`이면 `"iso"`
  - 아니면 `hint = (label+" "+placeholder).toLowerCase()`로 판정합니다.
    - `/yyyymmdd|\d{8}|8\s*자리|8桁/` → `"compact"`
    - `/yyyy\s*-\s*mm|\d{4}-\d{1,2}-\d{1,2}/` → `"iso"`
    - `/yyyy\s*\/\s*mm|\d{4}\/\d{1,2}\/\d{1,2}/` → `"slash"`
    - `/yyyy\s*\.\s*mm|\d{4}\.\s*\d{1,2}\.\s*\d{1,2}/` → `"dot"`
    - 그 밖에는 라벨이 `/[぀-ヿ]|生年月日|誕生日/`이면 `"slash"`, 아니면 `"dot"`
  - 라벨은 한도·필수 표시를 지우기 전 원래 문자열을 씁니다.

**`lib/application-form.ts`**
- 새 타입: `AddressKind = "address"|"residence"`, `DateFormat = "iso"|"compact"|"dot"|"slash"`
- `Source`에 `AddressKind`를 추가하고, `Field`에 `format?: DateFormat`를 추가합니다.
- `formatBirthDate(iso, format="dot")`: ISO가 아니면 ""입니다. 결과는 iso `1999-03-02`, compact `19990302`, dot `1999.03.02`, slash `1999/03/02`입니다.
- `draft()`에서 `choose` 처리 바로 뒤에 분기를 추가합니다:
  - address → `fullAddress(profile)`
  - residence → `residence(profile)`
  - birthDate → `formatBirthDate(profile.birthDate, field.format)`
- nameEn, postcode, region, city, addressDetail은 기존 `profile[kind]` 경로로 처리됩니다.

**일본어판**: `localize()`가 `...record.profile`을 펼치므로 새 키는 원본 값을 그대로 씁니다(번역·AI 전송 없음). 주석만 갱신합니다.

**예시 양식**
- `sample-career.html` 성명 뒤에 휴대폰 번호(tel), 생년월일(date), 주소 칸을 추가합니다.
- `sample-ja.html` メールアドレス 행 뒤에 `生年月日`(date)과 `現住所` 행을 추가합니다.
- (기존 e2e `job-sites.spec`·`japan.spec`이 예시 양식의 칸 수·순서에 의존하면 그 테스트의 기대값도 함께 고치세요.)

**확장**
- `manifest.json`의 version을 `0.8.0`으로 올리고, worker 문구를 바꿉니다(3.1).
- `apps/web/README.md`의 `zip -j …` 명령으로 `public/bridge/intro-form-bridge.zip`을 다시 만듭니다(명령이 가리키는 작업 위치를 README에서 확인).
- `unzip -l`로 4개 파일이 들어 있는지 확인합니다.

---

## 5. 구현 단계

### 커밋 1: `Rename the résumé workspace and add personal details`
1. `lib/resume.ts`, `lib/experiences.ts`를 4.1대로 바꿉니다.
2. `lib/application-form.ts`를 4.9대로 바꿉니다.
3. `lib/japanese.ts`, `lib/translate.ts`의 머리 주석을 갱신합니다(로직 변경 없음).
4. `components/resume-editor.tsx`
   - `Field`를 확장합니다.
   - 섹션 배열 순서와 이름을 바꿉니다.
   - 인적 사항 블록(주소 fieldset, datalist)을 추가합니다.
   - `softMax`와 항목 `maxLength`를 붙이고, `add()`의 `maxEntries` 제한을 추가합니다.
   - 머리말 문구를 바꿉니다.
   - 아직 기존 `use-resume` API를 씁니다.
5. `entry-evidence.tsx`에 첨부 안내와 `maxLinks` 제한을 추가합니다.
6. 3.1 표의 문구를 모두 바꿉니다. `form-assistant`에 address/residence 소스를 추가하고, `japanese-resume`·`japanese-conversion`·`autofill-consent` 문구를 바꿉니다.
7. `form.js`와 예시 양식 두 개를 바꾸고, `manifest.json`·`worker.js`를 갱신한 뒤 zip을 다시 만듭니다.
8. `globals.css`에 다음을 추가합니다:
   - `.field-hint`, `[data-invalid]`(over 색)
   - `.section-note`
   - `.address-group`(border 0, 위 여백 1.05rem, legend는 `.resume-field > span` 스타일)
   - `.resume-loading`
   - `.index-save[data-state=warn|busy] svg`
   - `.sync-notice`(`[data-tone=warn]`은 over-wash 배경과 over 테두리, `.sync-actions`는 flex)
9. `src/lib/resume.test.ts`를 추가하고, `package.json`의 `test` 스크립트에 넣습니다.

### 커밋 2: `Store the résumé as sealed, versioned documents per user`
1. `vault/models.py`에 `ResumeDocument`를 추가하고, 마이그레이션 두 개(모델, RLS)를 만듭니다.
2. `vault/resume.py`를 만듭니다: 문서 모델(4.5), `clean_document`, `full_address(profile: dict) -> str`, `birth_variants(iso) -> list[str]`, `known_pii(user)`
3. `vault/schemas.py`에 추가합니다:
   - `ResumeDocIn(Schema)`: `version: int = Field(ge=0)`, `data: dict`
   - `ResumeDocOut(Schema)`: `kind: str`, `version: int`, `data: dict|None`, `updated_at: datetime|None`
4. `vault/api.py`에 4.4의 GET/PUT과 `_resume_kind`, `_check_owner(request)`, `_record_update`를 추가합니다. 상수: `MAX_DOCUMENT_BYTES = 512 * 1024`, `SAVE_LIMIT_PER_MINUTE = 120`
5. `accounts/api.py` 내보내기에 `resume`과 `resume_ja`를 추가합니다.
6. `ai/translate.py`, `ai/views.py`, `applications/stream.py`를 4.8대로 바꿉니다.
7. 테스트(6장)를 추가한 뒤 `uv run ruff format .`을 실행합니다.

### 커밋 3: `Sync the résumé with the account when signed in`
1. `use-session.ts`에서 함수 두 개를 export합니다.
2. `doc-sync.ts`와 그 테스트를 만들고, `doc-store.ts`와 `resume-store.ts`를 만듭니다.
3. 호출하는 쪽을 옮깁니다:
   - `resume-editor`: `useResumeRecord`/`useJapaneseVersion`, `resumeStore.change`, `updateProfile`로 바꿉니다. `persisted` state는 지우고, 로딩·오류 분기와 해시 effect를 추가하고, 저장 표시를 4.7 상태로 바꿉니다.
   - `japanese-resume`, `japanese-conversion`(`flush` 추가), `form-assistant`, `job-sites`, `connected-application` 등 `use-resume`/`use-japanese`를 쓰는 모든 곳을 옮깁니다.
   - `components/use-resume.ts`, `use-japanese.ts`는 삭제합니다. `grep -rn "use-resume\|use-japanese" src`가 아무것도 찾지 않아야 합니다.
4. `resume-sync-notice.tsx`를 만들어 에디터 머리말 아래에 둡니다.
5. `account-settings.tsx`에 안내 문구와 로그아웃 확인을 추가하고, `app-sidebar.tsx`의 `SealNote`를 바꿉니다.
6. `tests/browser/resume-account.spec.mjs`를 추가합니다.

### 커밋 4: `Update the privacy policy, docs and ADR-0007 for account résumé storage`
1. 문구를 갱신합니다: `policy-page.tsx`, `settings/security/page.tsx`, `guide/page.tsx`
2. `docs/adr/0007-server-resume-storage.md`를 씁니다.
   - 상태: 채택(2026-12-06)
   - 맥락: 지금까지 이력서는 브라우저에만 있었습니다.
   - 결정: 4.2~4.8
   - 결과: 기기 간 이어쓰기와 키 파기 삭제를 얻습니다. 대신 서버가 PII를 더 보관하고, 문서 전체를 쓰고, 오프라인 변경은 탭 안에만 남습니다.
   - 대안: 정규화한 행, 클라이언트 종단 암호화, 파일 내보내기·가져오기
   - `docs/adr/README.md` 표에도 추가합니다.
3. `docs/design/resume-data.md`를 새로 씁니다.
   - 저장 위치 표
   - 필드 표(목적, 일본어판 처리, AI 전송 여부)
   - mermaid ER
   - 두 문서의 JSON 예시와 한도
   - API와 오류 코드
   - 동기화 상태도(mermaid `stateDiagram-v2`)
   - 동의·로그아웃·탈퇴 규칙
   - 감사·내보내기
   - known_pii
4. `docs/04-architecture.md`
   - vault 설명을 갱신합니다.
   - "이력서 저장(로그인)" 시퀀스를 추가합니다.
   - ER에 `RESUMEDOCUMENT { uuid id PK string kind "source|ja" int version bytes data_ct }`를 추가하고, PROFILE에 "예약"이라고 적습니다.
5. `docs/01-security.md`
   - 봉인 예시와 수집하지 않는 항목을 갱신합니다.
   - "이력서는 브라우저에만" 서술: 인적 사항은 `vault.ResumeDocument`에 봉인한다로 바꿉니다.
   - 번역 설명을 바꿉니다(known_pii 마스킹).
   - 이력서 저장 하위 절을 추가합니다(버전/409, owner 헤더, 한도, 감사 10분 묶음).
   - 한도 표를 갱신합니다.
6. `docs/02-ui-design.md`: `/dashboard` 행과 이력서 관련 서술
7. `apps/web/README.md`: 이력서 저장 위치 서술과 "이력서 저장 위치" 절, e2e 설명
8. `apps/api/README.md`: vault 행
9. 루트 `README.md`: "다음 할 일"에서 "이력서를 계정에 저장" 항목을 완료로 정리

---

## 6. 테스트

### 웹 단위 테스트 (`npm test`)

`package.json`의 `test` 스크립트 끝에 두 파일을 덧붙입니다:
`… src/lib/resume.test.ts src/lib/doc-sync.test.ts`

**`src/lib/resume.test.ts`** (`./resume.ts`, `./experiences.ts`, `./application-form.ts`, `./japanese.ts`만 import — 이 파일들이 `@/` 값 import를 하면 테스트가 깨지니 확인하고, 필요하면 상대 경로로 바꿉니다)
- 새 키 parse와 문자열이 아닌 값 무시
- `serializeRecord`→`readRecord` 왕복 시 새 키 유지, 링크의 남는 속성 제거
- `fullAddress`, `residence`가 빈 칸을 건너뜀
- `formatBirthDate` 4가지 형식과 잘못된 입력은 ""
- 검사 함수 5개의 참/거짓 사례
- `draft()`
  - address → 조합된 주소
  - residence → "서울특별시 관악구"
  - birthDate는 format에 따라 바뀌고, 없으면 dot
  - nameEn, postcode
- `translationFields()` 경로에 새 키가 하나도 없음
- `localize()`가 새 키를 원본 그대로 유지

**`src/lib/doc-sync.test.ts`**
- 가짜 storage(Map, 쓰기 실패 토글, emit), 가짜 session(set + emit), 가짜 transport(서버 문서, 호출 기록, 다음 실패 종류 지정, load 실패 토글), 수동 `schedule`을 씁니다.
- 비동기 반영은 `const settle = () => new Promise(r => setImmediate(r))`로 기다립니다.
- 사례:
  1. 세션 loading 중 change를 무시하고 저장소도 건드리지 않음
  2. 로컬 모드: 바로 씀, 쓰기 실패하면 memory, 외부 변경을 다시 읽음
  3. 로그인: 계정 문서를 불러오고, flush 시 PUT이 base version과 owner를 담고, 버전 증가, localStorage는 안 건드림
  4. 불러오기 실패: error, change 무시, flush해도 PUT 0회, `retry()` 후 ready
  5. 409: conflict와 conflict 값이 생기고 flush는 false. `"mine"`은 서버 버전으로 PUT, `"theirs"`는 서버 값 채택(별도 사례)
  6. offline: dirty 유지, 재시도 예약, `retry()`로 saved
  7. auth: signed-out, 같은 사용자 다시 emit 시 저장됨
  8. 로컬 사본: localCopy 표시, 자동 PUT 없음, `importLocal` 성공 시 PUT version 0과 로컬 키 삭제, 실패 시 키 유지(별도 사례)
  9. 로그아웃: 서버 값이 버려지고 로컬 값으로 바뀜
  10. `discardLocal`

### API 테스트 (`uv run pytest`)

**`tests/test_resume.py`**
- 로그인 없으면 401
- 첫 GET은 version 0과 null
- 생성(0→1)과 갱신(1→2) 후 GET 데이터 일치
- 409 세 가지: 낡은 버전, 문서 없는데 version 1, 문서 있는데 version 0. 데이터는 바뀌지 않음
- `data_ct`에 주소 원문 바이트가 없음
- 알 수 없는 kind는 404
- 422 parametrize, 저장된 것 없음:
  - 모르는 키
  - body 20001자
  - birthDate "1999/03/02"
  - 1899년
  - entries 101개
  - kind "award"
  - ja 모르는 프로필 키
  - ja 지문 "xyz"
- 413
- 다른 사용자 격리
- `X-Intro-Owner` 불일치는 401이고 쓰지 않음, 일치하면 200
- 감사: create 1건, 갱신 2번에 update 1건, meta에 본문 없음
- 내보내기: `monkeypatch.setattr("intro.accounts.api.require_recent_auth", lambda r: None)` 후 `resume`과 `resume_ja` 포함(실제 함수 경로 확인)
- 탈퇴: 같은 monkeypatch 후 `DELETE /me`, RLS 컨텍스트 안에서 문서 0건
- source와 ja의 `data_ct`를 바꿔치기하면 `SealError`
- 웹이 만드는 실제 문서 모양(평평한 프로필 + entries, 그리고 일본어판 `{profile, entries, sources}`)이 422 없이 저장됨

**기존 파일에 추가**
- `test_translate.py`: 저장된 이력서의 영문 이름, 생년월일(점 형식), 전체 주소가 본문에 있어도 보낸 프롬프트에는 없고 응답에서는 복원됨
- `test_stream.py`: 이력서 `nameEn: "Kim Jiwon"`과 그 이름이 든 경험이 있어도 프롬프트에 없음
- `test_rls.py` (PostgreSQL 전용): `ResumeDocument` 소유자 격리

### e2e (브라우저 테스트)

**`tests/browser/resume-account.spec.mjs`**
- 세션 목: `page.route("**/_allauth/browser/v1/auth/session")`에 `{status:200, data:{user:{id:"u-1",email:"jiwon@example.com",display:"jiwon",has_usable_password:false}}, meta:{is_authenticated:true}}` (실제 세션 요청 경로와 응답 모양은 `lib/auth.ts`에서 확인)
- API 목: `**/api/v1/vault/resume/*` GET/PUT을 메모리 서버로 흉내 내고, 버전이 다르면 409
- 사례:
  1. 로그아웃: 새 칸 입력이 `intro.resume.source.v1`에 저장되고 "브라우저에 자동 저장"
  2. 로그인: v3을 불러오고, 입력 후 PUT `{version:3}`과 `x-intro-owner: u-1`, "계정에 저장됨", localStorage는 null
  3. 로컬 사본: 클릭 전 PUT 0회, "계정에 올리기" 후 PUT version 0, 로컬 키 삭제
  4. 409: 충돌 알림, "이 화면 내용으로 저장" 확인 후 새 버전으로 PUT
  5. GET 500: 경고 표시, "자기소개서 본문" 칸 없음, PUT 0회, "다시 시도"로 회복

기존 `japan.spec`과 `job-sites.spec`도 그대로 통과해야 합니다.

### 실행 명령
- `apps/web`: `npm run lint && npm test && npx next typegen && npx tsc --noEmit && npm run build`, 그리고 공통 규칙의 브라우저 테스트 명령
- `apps/api`: `uv run ruff check . && uv run ruff format --check .`, `uv run pytest`, `DJANGO_SETTINGS_MODULE=config.settings_test uv run python manage.py makemigrations --check --dry-run`

---

## 7. 완료 기준

1. 사용자에게 보이는 곳에 "자기소개서 작업실"과 "내 자기소개서"가 없습니다. `grep -rn "자기소개서 작업실\|내 자기소개서" apps/web/src apps/browser-extension`이 0건입니다.
2. `/dashboard`가 인적 사항부터 보여 주고, 새 칸 6개를 저장합니다. 로그아웃 상태의 저장 키와 형식은 기존과 같습니다.
3. 예시 양식에서 자동 작성이 됩니다.
   - 경력형: 생년월일(date) `1999-03-02`, 주소 "서울특별시 관악구 관악로 1"
   - 일본 ES: `生年月日`, `現住所`
4. 로그인 상태에서 편집은 디바운스한 PUT으로만 저장되고, localStorage는 바뀌지 않습니다. 새로고침하면 서버 값이 보입니다.
5. 다른 탭에서 바꾸면 409가 나고, 아무것도 덮어쓰지 않은 채 선택지를 보여 줍니다.
6. GET이 실패하면 편집할 수 없고 PUT도 보내지 않습니다.
7. 로그인 전 사본은 버튼을 누르기 전에는 올라가지 않습니다. 올린 뒤에는 로컬 키가 지워집니다.
8. 저장하지 못한 변경이 있으면 로그아웃할 때 확인 창이 뜨고, 탭을 닫을 때 브라우저 경고가 뜹니다.
9. DB에는 암호문만 있고, RLS 테스트를 통과하고, 탈퇴하면 문서가 사라지고, 내보내기에 `resume`과 `resume_ja`가 있습니다.
10. 번역 프롬프트에 저장된 주소, 생년월일, 영문 이름이 없습니다.
11. 정책, 계정 화면, 사이드바, 문서, ADR-0007이 실제 저장 위치와 맞습니다.
12. 6장의 명령이 모두 통과합니다.

---

## 8. 위험·주의점과 다른 기능과의 접점

**구현할 때 주의할 점**
- React Compiler 린트: 렌더 중 `Date`나 random을 쓰지 말고, effect 안에서 setState하지 마세요. 알림 동작은 모두 이벤트 처리기에서 합니다.
- 훅은 조기 반환보다 앞에 둡니다.
- `doc-sync.ts`는 노드 타입 제거 방식으로 실행되므로 지울 수 있는 문법만 씁니다.
- 실패한 불러오기 뒤에 `change`나 `importLocal`이 저장하지 않는지 테스트로 지키세요. 가장 큰 위험입니다.
- `getSnapshot`이 매번 새 객체를 돌려주면 무한 렌더가 납니다.
- 세션 확인 중에는 로딩을 보여 줍니다.
  - API가 없는 Vercel·dev 환경에서는 빠르게 unavailable이 되어 로컬 모드로 갑니다.
  - API가 응답 없이 멈추면 로딩이 계속됩니다. 이번 범위에서는 받아들입니다.
- 서버 오류 메시지에 사용자 입력을 넣지 마세요.
- `ResumeDocument`를 admin에 등록하지 마세요.
- 마이그레이션 이름은 `--name resume_document`로 만드세요. RLS 마이그레이션의 의존성이 이 이름을 씁니다.
- `form.js`를 바꾸면 zip을 반드시 다시 만들고, 문구의 0.8.0도 함께 바꾸세요.
- 정책의 적용일을 바꾸세요.

**B와 겹치는 곳**
- `app-sidebar.tsx`에서 A는 NAV 라벨과 `SealNote`만 바꿉니다.
- B는 `active` 식과 `workspace-navigation.ts`의 "지원서 목록"을 바꿉니다. A의 라벨을 유지해야 합니다.

**C와의 계약**
- `const {record, source, status, save} = useResumeRecord()`, import는 `@/lib/resume-store`입니다.
  - `source`: `"local"|"server"`
  - `status`: `"loading"|"ready"|"error"`. error면 쓰지 않습니다.
  - `sync`: 저장 상태
  - `save(next | updater)`
- `record.profile.address`라는 키는 없습니다.
  - 주소 전체는 `fullAddress(record.profile)`, 거주지는 `residence(record.profile)`입니다. 둘 다 `@/lib/resume`의 순수 함수입니다.
  - 개별 키는 `region`, `city`, `addressDetail`, `postcode`입니다.
  - 그 밖의 인적 사항 키는 `nameEn`, `birthDate`입니다. `phone` 라벨은 "휴대폰 번호"입니다.
- `/ai/feedback`도 `[("NAME", 이름)] + known_pii(request.user)`로 가리기를 권합니다. 인적 사항 칸 자체를 AI에 보내지 마세요.
- 저장하는 화면은 `<ResumeSyncNotice/>`를 재사용할 수 있습니다.

**D와의 계약**
- 각 항목에 `id="entry-{id}"` 앵커가 있고, 준비되면 해시 위치로 스크롤합니다. 항목 id는 바뀌지 않습니다.
- 재사용 도우미는 `createBrowserDocStore<T>({localKey, endpoint, parse, serialize})`와 `useDocSnapshot`입니다(`@/lib/doc-store`).
  - D의 엔드포인트는 이 형식을 따라야 합니다: `GET → {version, data|null}`(없으면 version 0), `PUT {version, data} → {version, data}`, 409 버전 충돌, `X-Intro-Owner` 불일치 401.
  - 동의 UI는 `localCopy`, `importLocal`, `discardLocal`을 쓰면 됩니다.
  - `flushAllDocs`가 D의 저장소도 포함하므로 로그아웃 확인이 자동으로 적용됩니다.
- D의 마이그레이션은 A의 RLS 마이그레이션 뒤에 옵니다.
- 이름이 겹치지 않습니다: 모델 `ResumeDocument`/`BankDocument`, 내보내기 키 `resume`·`resume_ja`/`bank_items`·`resume_variants`, 로컬 키 `intro.resume.source|ja.v1`/D의 두 키, 감사 이벤트 `vault.resume.*`.
- `/ai/recommend`도 `known_pii`를 쓰세요.

**여러 기능이 같이 건드리는 파일**
- `vault/models.py`, `vault/api.py`, `vault/schemas.py`, `accounts/api.py`(D)
- `policy-page.tsx`, `docs/01-security.md`, `docs/04-architecture.md`, `globals.css`, `package.json`의 test 스크립트(C·D)
- `app-sidebar.tsx`(B), `form-assistant.tsx`, `resume-editor.tsx`(D가 이력서 링크를 붙일 수 있음)
- 브랜치가 순서대로 이어지므로 충돌은 아니지만, 뒤 기능은 A의 문구와 계약을 지워서는 안 됩니다.

### 구현에 중요한 파일
- apps/web/src/lib/doc-sync.ts (새 파일: 동기화 엔진과 계약)
- apps/web/src/lib/resume-store.ts (새 파일: C·D가 쓰는 `useResumeRecord`)
- apps/web/src/components/resume-editor.tsx
- apps/api/intro/vault/api.py (+ `vault/models.py`, 새 파일 `vault/resume.py`)
- apps/web/public/bridge/form.js
