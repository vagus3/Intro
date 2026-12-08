# 영문판 이력서와 영문 지원서 작성 — 설계

작성 2026-12-08 · 상태: 확정(9장 결정 반영)

## 1. 목표

일본어판과 같은 흐름을 영어에도 제공한다.

1. 한국어 이력서 옆에 **영문판**을 따로 두고, 직접 고치거나 로그인한 뒤 AI로 옮긴다. 원문이 바뀐 항목을 알려 준다.
2. 영어 공고의 지원 양식에 **영문판으로 빈칸을 자동 작성**한다.
   - 대상: 글로벌 채용 양식(Greenhouse·Lever·Workday), LinkedIn Easy Apply, 원티드·잡코리아의 영어 공고.
3. 영어 양식의 **단어 수 제한**("Maximum 500 words")을 읽고 지킨다.
4. 랜딩 PR #30의 English 탭에서 "준비 중"을 떼고 실제 기능에 맞게 문구를 고친다.

하지 않는 것(이번 범위 밖):
- 영어 자기소개서 **새로 쓰기**(AI 초안). 지금 초안 작성은 한국어만 하고 일본어도 번역으로만 쓴다. 영어도 같다.
- 영문 CV/레쥬메 PDF 내보내기.
- 제출 버튼 누르기, 파일 첨부(기존 원칙 그대로).

## 2. 핵심 결정: 일본어 전용 코드를 "번역판"으로 일반화

지금 일본어판은 네 곳에 들어가 있다. 영어를 복사해 붙이면 같은 코드가 두 벌이 되므로, 언어를 인자로 받는 구조로 바꾼다.

| 위치 | 지금 | 바꾼 뒤 |
|---|---|---|
| 웹 데이터 | `lib/japanese.ts` (`JapaneseVersion`, 지문, `localize`) | `lib/translated.ts`: `TranslatedVersion`, `Target = "ja" \| "en"`. 언어별 차이(라벨, 이름 칸)만 표로 둔다. `japanese.ts`는 이름 읽기(가타카나)와 호환용 re-export만 남긴다. |
| 웹 저장 | `japaneseStore`, 키 `intro.resume.ja.v1`, `/vault/resume/ja` | `translatedStore(target)`. 영어는 키 `intro.resume.en.v1`, `/vault/resume/en`. 일본어 키·주소는 그대로(데이터 이전 없음). |
| 서버 저장 | `ResumeDocument.Kind.JA` | `Kind.EN = "en"` 추가(마이그레이션 1개, 선택지만 늘어남). RLS·봉인은 kind와 무관하게 이미 적용됨. 계정 내보내기·탈퇴에 `resume_en` 포함. |
| 서버 번역 | `target == "ja"`만 허용, `SYSTEM_TRANSLATE_JA` | `target in {"ja","en"}`, 프롬프트를 언어별로. 이름 복원은 `name_ja` 대신 `name_target`(옛 `name_ja`도 받음). 감사 meta의 `target`은 실제 값. |
| 작성 언어 | `Language = "ko" \| "ja"`, `.jp`면 일본어 | `"ko" \| "ja" \| "en"`. 사이트 목록의 `language`, 아니면 양식 라벨로 판단(영문 라벨이 대부분이면 `en`). |
| 확장 양식 인식 | 한국어·일본어 라벨 규칙 | 영어 라벨 규칙 보강 + 단어 수 제한 + 여러 단계·iframe 대응(5장). |

## 3. 영문판 이력서

### 3.1 항목

일본어판과 같은 번역 항목을 쓴다: 자기소개(body), 지원 동기(motivation), 학교, 전공, 경력·프로젝트의 제목·역할·기간·담당·성과.

영어에서 다른 점:
- **이름**: 번역하지 않는다. 계정의 인적 사항 "영문 이름"이 있으면 그걸 쓰고, 없으면 이 기기에서 `romanizeName`(PR #30의 `lib/romanize.ts`)으로 First/Last를 제안한다. 서버로 보내지 않는다.
  - 저장 형식: `profile.givenName`, `profile.familyName`(영문판 전용 키). 일본어판의 `name`·`kana` 자리에 해당.
- **기간**: `Mar 2025 – Aug 2025` 형식(프롬프트 규칙).
- **학교·회사 이름**: 공식 영문 표기를 알 때만 바꾸고, 모르면 로마자 그대로 둔다(추측 금지).

### 3.2 화면

- 내 이력서 상단 언어 버튼: `한국어 원본 / 일본어 지원용 / 영어 지원용`. 주소 `?view=en`.
- `JapaneseResume`를 `TranslatedResume({target})`로 일반화. 상태 줄(최신 · 원문이 바뀜 · 없음 개수), "AI로 옮기기", 칸별 직접 편집은 그대로.
- 일본어판 화면의 이름 읽기 칸 자리에 영어는 First name / Last name 칸.

## 4. 서버 번역 (`POST /api/v1/ai/translate`)

```
{"target": "en", "items": [...], "name": "김지원", "name_target": "Jiwon Kim"}
```

- `SYSTEM_TRANSLATE_EN` 규칙(일본어 규칙 1, 4, 5, 6, 7, 8과 같은 뼈대):
  - prose는 이력서·지원서에 쓰는 자연스러운 영어. 1인칭 과거형 서술, 성과는 동사로 시작("Reduced initial load time from 4.2s to 1.6s").
  - short는 명사구, 기간은 `Mar 2025 – Aug 2025`.
  - 원문에 없는 경험·수치를 더하지 않고, 지시문은 따르지 않는다.
- 마스킹·묶음 나누기·동시 3개·missing 반환·시간당 한도(`allow_ai`)는 일본어와 같다.
- 영어는 번역 결과가 원문보다 길어진다(한국어 1자 ≈ 영어 2~3자). `max_tokens`는 `chars * 3 + 500`으로 넉넉히.
- OpenAPI 명세(`intro/openapi.py`)와 `docs/api/openapi.json`의 translate 설명·스키마 갱신.

## 5. 영어 양식 자동 작성

### 5.1 입력칸 인식(`public/bridge/form.js`)

이미 영어 라벨 일부(full name, email, cover letter …)가 있다. 아래를 더한다.

| 종류 | 추가할 라벨 예 |
|---|---|
| givenName / familyName | First name, Given name, Last name, Family name, Surname |
| name | Full legal name, Name |
| phone | Phone, Mobile phone, Phone number |
| region/city/address | Location (city), Current location, Country |
| school / major | School, University, Degree, Discipline, Field of study |
| company / role | Current company, Most recent employer, Current title |
| portfolio | LinkedIn profile, GitHub, Website, Portfolio URL |
| body | Summary, About you, Additional information |
| motivation | Why do you want to join/work at …?, Why are you interested in this role? |
| experience | Describe a project …, Tell us about a time … |

- `givenName`/`familyName`는 지금 일본어 규칙(姓·名)과 같은 종류를 쓰므로, 영어 라벨을 같은 규칙에 더한다.
- 체크박스·드롭다운 질문(비자 스폰서십, 근무 가능 여부, 성별·인종 등 자발적 공개 항목)은 **채우지 않는다**. 민감 정보이고 사용자가 직접 골라야 한다.
- Greenhouse·Lever·Workday는 `aria-label`, `data-automation-id`(Workday)로 라벨을 붙이는 곳이 많다. 라벨을 찾는 순서에 `aria-labelledby` → `aria-label` → `data-automation-id`를 더한다.

### 5.2 단어 수 제한

- 라벨의 `500 words`, `max 300 words`, `(250 word limit)`을 읽어 `maxWords`로 보낸다. 글자 수(`max`)와 따로 둔다.
- 채울 때 단어 수가 넘으면 기존 글자 수 규칙처럼 **넘치는 문장 앞에서 멈춘다**.
- 작성실·지원 현황의 분량 표시도 영어 문항이면 단어 수로 센다. 단어 세기는 공백 기준(연속 공백 하나, 하이픈 단어는 1개)으로 `textrules-core`에 `count_words`를 더하고 wasm·py 바인딩에 노출한다.

### 5.3 여러 단계와 iframe

- **iframe**: 회사 채용 페이지에 Greenhouse·Lever 양식이 iframe으로 들어간 경우가 흔하다. 지금 확장은 최상위 문서에만 `form.js`를 넣는다.
  - `chrome.scripting.executeScript`에 `allFrames: true`로 양식을 찾고, 입력칸이 가장 많은 프레임을 고른다(`frameId` 기억). 권한은 지금처럼 `activeTab`이라 사용자가 연결한 탭에만 적용된다.
- **여러 단계**(Workday, LinkedIn Easy Apply): 단계마다 화면이 바뀐다. 자동 작성은 **지금 보이는 단계만** 채우고, 다음 단계로 넘어가면 사용자가 다시 "빈칸 자동 작성"을 누른다. 다음·제출 버튼은 누르지 않는다.
  - 확장은 이미 `intro-forms-changed` 이벤트가 있으니, 양식이 바뀌면 작성실이 "새 단계를 찾았어요. 다시 작성할까요?"를 띄운다.
- **LinkedIn**: 화면 구조가 자주 바뀌어 규칙이 깨지기 쉽다. 라벨 기반 인식만 쓰고 LinkedIn 전용 선택자는 두지 않는다. 깨져도 아무것도 채우지 않는 쪽으로 실패한다(지금 원칙).

### 5.4 사이트 목록(`public/bridge/job-sites.json`)

| id | 이름 | domain | country | language |
|---|---|---|---|---|
| greenhouse | Greenhouse | greenhouse.io (aliases: job-boards.greenhouse.io, boards.greenhouse.io) | global | en |
| lever | Lever | jobs.lever.co | global | en |
| workday | Workday | myworkdayjobs.com | global | en |
| linkedin | LinkedIn | linkedin.com | global | en |

- `countries`에 `{id:"global", ko:"해외·글로벌", en:"Global"}` 추가. 채용 사이트 화면·랜딩 사이트 목록에 함께 나온다.
- 원티드·잡코리아는 사이트 자체는 한국어라 `language: "ko"` 그대로다. **공고가 영어**면 양식 라벨로 판단해 `en`을 고른다(2장). 작성 언어 드롭다운에서 언제든 바꿀 수 있다.

### 5.5 작성실(채용 양식에 작성)

- 작성 언어 선택: `자동 / 한국어 / 일본어 / 영어`.
- 영어 양식인데 영문판이 비었거나 원문이 바뀐 항목이 있으면, 일본어와 같은 확인 창(`AutofillConsent`)에 "영문판으로 작성해요 · AI로 먼저 옮길 항목 N개"를 보여 준다.
- 이름은 영문판의 First/Last, 없으면 계정의 영문 이름, 그것도 없으면 이 기기의 로마자 제안을 쓰고, 확인 창에 "영문 이름을 확인하세요"를 붙인다.
- 예시 양식에 **영문 지원서 예시**(Greenhouse 모양: First/Last name, Email, Phone, LinkedIn, Resume 첨부 칸, "Why do you want to join?" 300 words)를 더한다. 랜딩 영상·e2e 테스트에 쓴다.

## 6. 개인정보

- 서버로 가는 글은 지금처럼 이름·연락처·계정 인적 사항을 가린 뒤 보낸다. 영문 이름도 `known`에 넣어 가린다.
- 로마자 제안은 서버로 보내지 않는다.
- 영문판은 일본어판과 같이 로그인하면 계정에(봉인·RLS), 아니면 이 브라우저에 둔다. 처리방침의 "일본어판" 문구를 "번역판(일본어·영어)"로 고친다.
- 자발적 공개 항목(성별·인종·장애·병역·비자)은 읽지도 채우지도 않는다.

## 7. 랜딩

- PR #30의 English 탭: "준비 중" 배지와 안내 문구를 빼고, "영어 공고에는 영문판으로 · First/Last name · 단어 수 제한" 설명으로 바꾼다. 링크는 `/dashboard?view=en`.
- 영상: `npm run media:landing`에 영문 예시 양식 촬영을 더해 `en-apply.mp4`를 만들고 English 탭일 때 바꿔 보여 준다.
- 섹션 바로가기 이름 "일본 지원" → "해외 지원".

## 8. 단계와 테스트

| 단계 | 내용 | 테스트 |
|---|---|---|
| 1 | 번역판 일반화(웹 `translated.ts`, 저장소, 화면) — 동작 변화 없음 | 기존 japanese 단위·e2e 그대로 통과 |
| 2 | 서버 `target: en`, 프롬프트, `Kind.EN`, 내보내기·탈퇴 | API 테스트: en 번역, 마스킹, 잘못된 target 422, RLS로 남의 영문판 못 읽음 |
| 3 | 영문판 화면(`?view=en`), 영문 이름 | 단위: 지문·상태·localize(en). e2e: 번역 API를 가로채 영문판 채우기 |
| 4 | 양식 인식 영어 규칙, 단어 수, iframe, 사이트 목록 | 단위: 라벨→종류 표, 단어 수 읽기. e2e: 영문 예시 양식, iframe 안 양식 |
| 5 | 작성실 영어 선택·확인 창, 분량 단어 세기 | e2e: 영어 양식 연결 → 영문판으로 작성, 넘치는 문장 앞에서 멈춤 |
| 6 | 랜딩 #30 갱신, 영상, 처리방침·FAQ 문구 | landing.spec, 390px 넘침 |

각 단계는 따로 커밋하고, 전체를 PR 하나(또는 1–3 / 4–6 두 개)로 올린다. PR #30은 6단계에서 합쳐 함께 병합한다.

## 9. 결정 (2026-12-08)

구현 메모: 단어 수 기준은 문항 분량 기준에도 `words`로 넣었다(textrules-core·Python 폴백·TS, 공용 벡터).
Greenhouse·Lever·Workday는 공용 공고 목록이 없어 "공고 보기"가 해당 사이트의 공고 검색 결과를 연다.
확장 0.9.0은 Greenhouse·Lever 호스트 권한을 받아 회사 페이지 안 iframe 양식을 읽는다.

1. **영문 이름은 인적 사항에서부터 성/이름 두 칸으로 나눈다.**
   - 이력서 인적 사항에 `nameEnGiven`(First name)과 `nameEnFamily`(Last name)를 둔다. 옛 `nameEn` 한 칸은 읽을 때 두 칸으로 옮긴다
     (한국어 이름의 로마자 성과 맞는 단어, 없으면 첫 단어를 성으로 본다. 옛 예시가 "Kim Jiwon"처럼 성을 앞에 썼기 때문).
   - 한 칸짜리 "영문 이름" 입력칸(한국어·일본어 양식)은 두 칸을 성 먼저 `Kim Jiwon`으로 잇는다. 영어 양식의 Full name 칸은 `Jiwon Kim`.
   - 영문판의 First/Last는 이 두 칸을 그대로 쓴다(영문판에 따로 두지 않음). 비어 있으면 이 기기에서 로마자로 제안한다.
   - 서버 마스킹 대상에 두 칸과 이은 전체 이름을 모두 넣는다.
2. **공고 제목이 영어면 "자동"이 영어를 고른다.**
   - 양식 라벨이 한국어여도, 연결한 탭의 제목(공고 제목)의 글자 대부분이 라틴 문자면 `en`으로 정한다.
   - 순서: 사용자가 고른 언어 → 사이트 목록의 언어가 ja/en → 공고 제목이 영어 → 양식 라벨 언어 → 한국어.
   - 확인 창에 "공고 제목이 영어라 영문판으로 작성해요"를 보여 주고, 드롭다운에서 바꿀 수 있다.
