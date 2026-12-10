# B. 지원서 목록을 지원 현황으로 통합: 설계서

- 브랜치: `feature/overview-merge`. A의 `feature/resume-profile`에서 분기한다.
- 조사 기준: `main` 3565011.
- 경로: 코드 경로는 `apps/web/` 기준이다. 줄 번호는 main 기준이므로 A 브랜치에서는 줄 번호가 아니라 내용으로 위치를 찾는다.

## 1. 현재 상태

**통합이 이미 되어 있는지 확인한 결과: 없다.**
- `main`과 모든 로컬·원격 브랜치를 확인했다.
  - `feature/person-logo`: 로고 파일 2개만 바꿨다.
  - `origin/ui/applications-guide`: 9165e20이며 이미 main에 들어가 있다.
  - `feat/*`, `feature/question`: 병합이 끝났다.
- 이 중 `/overview`와 `/applications`를 합친 커밋은 없다. 따라서 작업을 진행한다.

**지난 요청으로 이미 된 것(9165e20, PR #20). 그대로 재사용하고 리팩토링하지 않는다.**
- `src/app/(app)/applications/page.tsx`의 문항 표시: 문항 제목(`q.short`)과 짧은 상태 글자를 보여 준다.
  - 제목에 `title={q.prompt}`가 붙고, 마이나비 공고는 `lang="ja"`다.
  - 상태 글자는 `lib/answer-progress.ts`의 `answerProgress()`가 만든다. 예: `495 / 700자`, `아직 비어 있어요`, `3자 초과`.
- 상태 칩 `STATUS_LABEL`(작성 중 / 제출 준비 / 제출 완료 / 서류 합격).
- 버튼 이름 `ACTION_LABEL`(이어 쓰기 / 검토하기 / 답변 보기). 접근 이름은 `"{회사} 지원서 {버튼}"`이다.

**두 화면은 같은 목록이다. 이것이 통합 근거다.**

| | `/overview` (`overview/page.tsx`) | `/applications` |
|---|---|---|
| 데이터 | `postings` 전체를 `dday` 오름차순으로. 자르지 않는다(L28) | 같은 데이터, 같은 정렬(L17) |
| 행 | D-day, 짧은 마감일, 회사, 직무, 출처 칩, "문항 n/m 완료, 다음 문항…", `ManuscriptMeter`(L74–76) | D-day, 마감일, 회사, 직무, 출처, **문항 제목과 상태 글자**, **상태 칩** |
| 이동 | "이어 쓰기" → `/applications/{id}` | 상태별 버튼 → 같은 주소 |
| 결과 | 오른쪽 열 "결과"(`recentResults`) | "결과가 나온 지원서"(같은 `recentResults`) |
| 그 밖 | "전체 보기" → `/applications`. 이미 전부 보여 주므로 더 볼 것이 없다 | 표가 `min-w-[720px]`와 `overflow-x-auto`라 휴대폰에서 옆으로 밀린다. 프로젝트 문서 `설계-결정-요약.md`의 "남은 문제"에도 적혀 있다 |

판단: 합친다. 목록 화면에만 있는 정보는 문항 제목, 상태 글자, 상태 칩뿐이다.

**참조 전수 조사(grep) 결과**

바꿀 곳:
- `src/lib/workspace-navigation.ts` L7(지원서 목록 항목): 사이드바(`app-sidebar.tsx` NAV)와 랜딩 헤더(`landing/header.tsx`)가 함께 쓴다.
- `overview/page.tsx` L43 "전체 보기".
- `components/workspace/workspace.tsx` L162–168: 경로 표시 "지원서 / {회사}".
- `app-sidebar.tsx` L28 활성 규칙: 목록 메뉴가 빠지면 작성실(`/applications/[id]`)에서 어떤 메뉴도 활성으로 표시되지 않는다.
- `docs/02-ui-design.md` L17, L22.
- `lib/answer-progress.ts` L12 주석.

바꾸지 않을 곳:
- `/applications/hanbit-frontend` 링크: 랜딩 `src/app/page.tsx`의 WORKSPACE, `posting-import.tsx`, 루트 README. 모두 작성실로 가는 링크라 유지한다.
- `/guide`, `public/sw.js`, API 푸시 URL(`/dashboard`), 기존 Playwright 테스트(`job-sites`, `japan`): `/applications`를 참조하지 않는다.

`next.config.ts`:
- redirects가 없다.
- 정적 미리보기(`STATIC_EXPORT=1`)는 `output: "export"`, `trailingSlash: true`이다.
- headers와 rewrites는 정적 빌드가 아닐 때만 정의된다(L59~).

## 2. 목표와 범위

**바꾸는 것**
1. `/overview`를 모든 공고를 보는 유일한 목록으로 만든다.
   - 마감 순서로 보여 준다.
   - 행에는 회사, 직무, 출처, D-day, 문항 제목과 상태 글자, 지원 상태 칩, 상태별 버튼이 들어간다.
   - 행은 새 컴포넌트 `PostingRow`로 만들고, C가 확장할 `detail` 자리를 둔다.
2. 사이드바와 랜딩 헤더에서 "지원서 목록"을 뺀다. `/applications`는 `/overview`로 보낸다. `/applications/[id]`(작성실)는 그대로 둔다.
3. 휴대폰에서는 표 대신 카드로 쌓아 가로 스크롤을 없앤다. 데스크톱은 3열 행으로 정보 밀도를 유지한다.
4. 링크, 문서, 테스트를 갱신한다.

**의도한 부수 효과**
- 지원 현황 목록에서 `ManuscriptMeter`, "문항 n/m 완료, 다음 문항…" 문장, `postingProgress()` 함수가 사라진다.
- 문항별 상태 글자가 그 역할을 대신한다.

**하지 않는 것**
- C의 범위: "이번 달 데이터 보호" 제거, 다른 픽셀·막대 시각 요소 제거, 덜 쓴 부분 분석, AI 피드백.
- D의 범위: 오른쪽 열 경험 보관함 블록.
- 오른쪽 열 "결과": 이미 같은 데이터를 보여 주므로 손대지 않는다.
- `answer-progress.ts` 로직, 버튼 이름 체계, `ManuscriptMeter`, 작성실, 목데이터는 바꾸지 않는다. 영어 문구도 추가하지 않는다.

**헤더 날짜("11월 29일 일요일")는 고정으로 둔다.** 이유는 세 가지다.
1. 목데이터의 `dday`(1, 3, 6, 12)와 `deadline`(11월 30일~12월 11일)이 11월 29일(일)을 기준으로 고정돼 있다. 오늘 날짜를 계산해 넣으면 "12월 6일" 아래에 "D-1 · 11월 30일"이 나오는 모순이 생긴다.
2. 이 페이지는 Cache Components가 켜진 서버 컴포넌트다. `new Date()`를 쓰려면 `connection()`과 `<Suspense>`가 필요하다(`node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md`의 "Random values and timestamps").
3. 정적 미리보기에서는 빌드한 시각으로 굳어 버린다.

즉 싼 수정이 아니다. 실제 공고 데이터로 바꿀 때 D-day와 함께 계산한다. 이 결정은 주석으로 남긴다. 인사 문장 "…님, 7일 안에 마감되는 지원서가 N건 있어요."도 그대로 둔다.

## 3. 화면 설계

**/overview: 왼쪽 섹션만 바꾼다**
```
11월 29일 일요일
지원 님, 7일 안에 마감되는 지원서가 3건 있어요.
진행 중인 지원서 ................................ 공고 가져오기 │ 경험 보관함(D)
마감이 가까운 순서로 보여 드려요.                               │ 이번 달 데이터 보호(C)
┌ D-1    누리소프트 백엔드 개발자 [잡코리아]         [작성 중] ┐ │ 결과
│ 11월 30일 1 자기소개          346 / 600바이트    [이어 쓰기] │
│          2 입사 후 포부      아직 비어 있어요               │
├ D-3    한빛테크 …                                         ┤
```
표시 순서는 누리소프트(D-1), 한빛테크(D-3), 모아페이(D-6), Sakura Systems(D-12)다.

**PostingRow 배치**
- 640px(sm) 이상: `[마감 72px | 회사·문항 | 상태·버튼]` 3열 grid.
  - 셋째 열에는 상태 칩을 위에, 버튼을 아래에 두고 오른쪽으로 정렬한다.
  - `detail`은 다음 줄에서 2~3열을 차지한다.
- 640px 미만: 한 열 카드. 위에서부터 다음 순서로 쌓인다.
  1. `D-3 12월 2일`
  2. 회사(h3), 직무, 출처 칩
  3. 문항 목록
  4. 상태 칩(왼쪽)과 버튼(오른쪽)
  5. `detail`

**상태별 표시**
- 마감 3일 이내: D-day가 `text-soon`으로 표시된다(기존 `DDay`).
- 버튼 강조: 마감 3일 이내이면서 draft 또는 ready인 공고만 primary다. 나머지는 secondary다. 지금 화면처럼 누리소프트와 한빛테크가 primary가 된다.
- 문항 상태 글자:
  - 정상: `495 / 700자`. 바이트 제한이면 `346 / 600바이트`.
  - 비어 있음: `아직 비어 있어요`.
  - 초과: `3자 초과`. `font-medium text-over`로 표시한다.
- 지원 상태:
  - ready: 칩 `tone="grid"`(기존 그대로), 버튼 "검토하기".
  - submitted, passed: 버튼 "답변 보기", 강조하지 않는다.
- 마이나비 공고: 직무와 문항 제목에 `lang="ja"`를 붙인다. 이 중 직무에 붙이는 것만 새로 하는 작업이다. `globals.css`에 `:lang(ja)` 규칙이 있다.
- 빈 목록: 목록 대신 `sheet` 문단을 보여 준다.

**문구**
- 한국어만 쓴다. 두 화면 모두 서버 컴포넌트이고, 기존에도 `t()`를 쓰지 않는다.
- 사이드바와 랜딩 헤더는 항목을 지우기만 하므로 새 영문 문구가 없다. 영어 라벨 "Overview"도 그대로다.

| 위치 | 문구 |
|---|---|
| 섹션 제목(h2) | 진행 중인 지원서 |
| 제목 옆 링크(→ `/postings/new`, "전체 보기" 대체) | 공고 가져오기 |
| 섹션 설명 | 마감이 가까운 순서로 보여 드려요. |
| 빈 목록 | 아직 가져온 공고가 없어요. 공고를 가져오면 문항과 마감일을 여기에서 볼 수 있어요. |
| 작성실 경로 | 지원 현황 / {회사} (링크 → `/overview`) |
| 이동 안내 화면(정적 미리보기에서만 보임) | 제목: "지원서 목록은 지원 현황으로 옮겼어요" / 설명: "공고별 문항과 작성 상태를 이제 지원 현황에서 마감 순서대로 볼 수 있어요." / 버튼: "지원 현황으로 이동" / 탭 제목: "지원 현황으로 이동" |

**접근성**
- 제목 구조는 h1(인사), h2 "진행 중인 지원서", h3 회사 순서다. 섹션은 이름이 있는 region이다.
- 공고 목록과 문항 목록은 모두 `ol`이다. 문항 번호의 `aria-hidden`은 기존 그대로 둔다.
- 행마다 링크는 버튼 하나만 둔다.
  - 회사명은 링크로 만들지 않는다. 같은 목적지로 가는 링크가 겹치는 것을 없앤다.
  - 접근 이름에 보이는 글자가 들어 있다(WCAG 2.5.3).
- 초과 상태는 색과 글자를 함께 쓴다.
- 버튼 높이는 36px다. 390px 폭에서 가로 넘침이 없다.
- 작성실(`/applications/*`)에서는 사이드바 "지원 현황"에 `aria-current="page"`를 단다. 경로 표시와 맞춘 것이다.
- 이동 안내 화면은 JS 없이도 링크로 이동할 수 있다. `router.replace`를 쓰므로 뒤로 가기가 안내 화면으로 되돌아오지 않는다.

## 4. 데이터·라우팅 설계

**새 파일 `src/lib/posting-list.ts`**
- 순수 함수만 둔다. JSX가 없으므로 `npm test`로 검사할 수 있다.
- import는 `lib/japanese.ts`처럼 상대 경로와 `.ts` 확장자를 쓴다.

```ts
import type { Posting } from "./mock-data.ts";
export type PostingStatus = Posting["status"];
export const STATUS_LABEL: Record<PostingStatus, string> = { draft: "작성 중", ready: "제출 준비", submitted: "제출 완료", passed: "서류 합격" };
// 버튼 이름은 눌렀을 때 할 일로: 쓰는 중이면 이어 쓰기, 다 썼으면 검토, 낸 뒤에는 보기만
export const ACTION_LABEL: Record<PostingStatus, string> = { draft: "이어 쓰기", ready: "검토하기", submitted: "답변 보기", passed: "답변 보기" };
/** 마감이 가까운 순서. 원본 배열은 바꾸지 않는다. */
export function sortByDeadline<T extends { dday: number }>(list: readonly T[]): T[] { return [...list].sort((a, b) => a.dday - b.dday); }
/** 행의 작업 버튼. 마감 3일 이내이고 아직 내지 않은 지원서만 강조한다. */
export function postingAction(p: Pick<Posting, "company" | "status" | "dday">) {
  const label = ACTION_LABEL[p.status];
  return { label, ariaLabel: `${p.company} 지원서 ${label}`, primary: p.dday <= 3 && (p.status === "draft" || p.status === "ready") };
}
/** "12월 2일 (수) 18:00" → "12월 2일" */
export function shortDeadline(deadline: string) { return deadline.split(" ").slice(0, 2).join(" "); }
```

**새 파일 `src/components/overview/posting-row.tsx`**
- 서버 컴포넌트다. `"use client"`를 붙이지 않는다.
- 서버 전용 API를 쓰지 않으므로, 나중에 클라이언트 트리 안에 들어가도 동작한다.

```tsx
import clsx from "clsx";
import type { ReactNode } from "react";
import { Chip, DDay, LinkButton } from "@/components/ui";
import { answerProgress } from "@/lib/answer-progress";
import { SOURCE_LABEL, type Posting } from "@/lib/mock-data";
import { postingAction, shortDeadline, STATUS_LABEL } from "@/lib/posting-list";
import { count, evaluate } from "@/lib/text-rules";

/**
 * 지원 현황의 공고 한 줄. <ol> 안에서 쓴다(<li>를 돌려준다).
 * 휴대폰: 마감 → 회사·문항 → 상태·버튼 → detail 순서로 쌓인 카드. sm 이상: [마감 | 회사·문항 | 상태·버튼] 3열.
 * detail: 공고별 추가 영역(덜 쓴 부분, AI 피드백 등). 다음 줄에서 2~3열 너비를 차지한다.
 *   상태가 필요한 UI는 "use client" 컴포넌트로 만들어 넘기고, 여러 개는 <>…</>로 묶는다.
 */
export function PostingRow({ posting: p, detail }: { posting: Posting; detail?: ReactNode }) {
  const action = postingAction(p);
  const lang = p.source === "mynavi" ? "ja" : undefined;
  return (
    <li className="grid grid-cols-1 gap-x-5 gap-y-3 p-5 sm:grid-cols-[72px_minmax(0,1fr)_auto]">
      <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
        <DDay days={p.dday} size="lg" />
        <span className="text-2xs text-ink-soft">{shortDeadline(p.deadline)}</span>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="font-semibold text-ink">{p.company}</h3>
          <span className="text-ink-soft" lang={lang}>{p.role}</span>
          <Chip>{SOURCE_LABEL[p.source]}</Chip>
        </div>
        <ol className="mt-3 flex flex-col gap-2 text-sm">
          {p.questions.map((q, i) => {
            const progress = answerProgress(evaluate(count(q.body, q.rule), q.limit), q.limit.basis);
            return (
              <li key={q.id} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-x-2.5">
                <span className="text-2xs tabular-nums text-ink-faint" aria-hidden="true">{i + 1}</span>
                <span className="text-ink" title={q.prompt} lang={lang}>{q.short}</span>
                <span className={clsx("whitespace-nowrap text-2xs", progress.tone === "over" ? "font-medium text-over" : "text-ink-soft")}>{progress.label}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-start">
        <Chip tone={p.status === "ready" ? "grid" : "plain"}>{STATUS_LABEL[p.status]}</Chip>
        <LinkButton href={`/applications/${p.id}`} variant={action.primary ? "primary" : "secondary"} aria-label={action.ariaLabel}>{action.label}</LinkButton>
      </div>
      {detail ? <div className="min-w-0 sm:col-start-2 sm:col-end-4">{detail}</div> : null}
    </li>
  );
}
```
Props를 늘릴 때는 선택 prop으로만 늘린다. 기존 호출 `<PostingRow posting={p} />`는 그대로 동작해야 한다.

**리다이렉트 방식과 근거**

node_modules의 문서와 소스로 확인했다.
1. `next.config`의 `redirects()`
   - 문서(`docs/01-app/03-api-reference/05-config/01-next-config-js/redirects.md`): "Redirects are checked before the filesystem". 렌더링 전에 HTTP 리다이렉트가 일어난다.
   - dev, `next start`, Docker standalone, Vercel에서 모두 동작한다.
   - 정적 내보내기는 지원하지 않는다(`docs/01-app/02-guides/static-exports.md`의 "Unsupported Features").
   - 정적 빌드에 정의하면 `server/config.js` L474에서 경고만 나고 동작하지 않는다.
2. 페이지에서 `redirect()` / `permanentRedirect()`
   - 정적 내보내기에서는 본문이 빈 오류 셸 `<html id="__next_error__">`로 저장된다(`server/app-render/app-render.js`의 `getErrorRSCPayload`).
   - 상태 코드와 Location 헤더는 `.meta`에만 남는다(`export/routes/app-page.js`). 정적 호스트는 이 파일을 쓰지 않는다.
   - 결과적으로 JS가 뜬 뒤에야 이동하고, 보이는 대체 링크를 넣을 수 없다.

**결정**
- `next.config.ts`의 정적이 아닌 분기에 `redirects()`를 추가한다. 위치는 `async headers()` 앞이다.
  - `permanent: false`, 즉 307로 둔다. 시안 단계라 브라우저가 영구 캐시하지 않게 한다.
- `src/app/(app)/applications/page.tsx`는 지우지 않고 "이동 안내" 화면으로 바꾼다.
  - 보이는 안내와 링크를 두고, 마운트되면 `router.replace("/overview")`를 호출한다.
  - 일반 빌드에서는 리다이렉트가 먼저 일어나므로 이 화면은 보이지 않는다.
- `source: "/applications"`는 정확히 그 주소에만 맞는다. `[id]/page.tsx`와 그 `generateStaticParams`는 그대로 둔다.

```ts
// 지원서 목록(/applications)은 지원 현황(/overview)으로 합쳤다. 작성실(/applications/[id])은 그대로.
// 정적 미리보기에서는 redirects가 동작하지 않아 app/(app)/applications/page.tsx가 안내와 링크를 보여 준다.
async redirects() {
  return [{ source: "/applications", destination: "/overview", permanent: false }];
},
```

새 파일 `src/components/redirect-on-mount.tsx`:
- `"use client"`.
- `export function RedirectOnMount({ href }: { href: string })`.
- `useRouter()`를 쓰고 `useEffect(() => { router.replace(href); }, [router, href])`. 반환값은 `null`.
- JSDoc에 "정적 미리보기 전용"이라고 적는다.

**사이드바**
- `workspace-navigation.ts`에서 `/applications` 항목과 `FileText` import를 삭제한다. 사이드바와 랜딩 헤더에서 함께 사라진다.
- `app-sidebar.tsx`의 `active` 식 끝에 아래 조건을 덧붙인다. 주석은 "지원서 목록을 지원 현황에 합쳐 작성실에서는 지원 현황을 표시"로 단다.
  ```ts
  || (href === "/overview" && pathname.startsWith("/applications"))
  ```

## 5. 구현 단계

**0. 브랜치 준비**
- [ ] 다음을 실행한다.
  ```
  cd /home/claude/intro && git status
  git checkout feature/resume-profile && git checkout -b feature/overview-merge
  git diff --stat main...HEAD
  ```
- [ ] A가 바꾼 `overview/page.tsx`, `app-sidebar.tsx`, `docs/02-ui-design.md`, `package.json`을 다시 읽는다.

**1. lib과 단위 테스트**
- [ ] `src/lib/posting-list.ts`를 위 코드대로 만든다.
- [ ] `src/lib/posting-list.test.ts`를 만든다(6절).
- [ ] `package.json`의 `"test"` 끝에 ` src/lib/posting-list.test.ts`를 덧붙인다. 다른 기능이 넣은 파일은 그대로 둔다.
- [ ] `npm test`로 확인한다.

**2. PostingRow**
- [ ] `src/components/overview/posting-row.tsx`를 위 코드대로 만든다.

**3. `src/app/(app)/overview/page.tsx`**
- [ ] import 정리
  - 지울 것: `ManuscriptMeter`, `DDay`, `LinkButton`, `SOURCE_LABEL`, `count`, `evaluate`.
  - 더할 것: `PostingRow`, `sortByDeadline`.
  - 유지할 것(오른쪽 열이 씀): lucide 아이콘, `Chip`, `SectionTitle`, `Link`, `experiences`, `persona`, `postings`, `recentResults`.
- [ ] `postingProgress()` 함수를 삭제한다.
- [ ] `const upcoming = sortByDeadline(postings);`로 바꾼다. `thisWeek` 계산은 그대로 둔다.
- [ ] 날짜 `<p>` 바로 위에 주석을 단다: `{/* 목데이터의 D-day·마감일이 11월 29일(일) 기준이라 날짜도 고정한다. 실제 공고 데이터로 바꿀 때 D-day와 함께 계산한다. */}`
- [ ] `<section aria-labelledby="deadline-heading">…</section>` 전체를 아래로 바꾼다.
  ```tsx
  <section aria-labelledby="applications-heading">
    <SectionTitle aside={<Link href="/postings/new" className="text-action">공고 가져오기</Link>}>
      <span id="applications-heading">진행 중인 지원서</span>
    </SectionTitle>
    <p className="mb-3 text-sm text-ink-soft">마감이 가까운 순서로 보여 드려요.</p>
    {upcoming.length > 0 ? (
      <ol className="sheet divide-y divide-rule">{upcoming.map((p) => <PostingRow key={p.id} posting={p} />)}</ol>
    ) : (
      <p className="sheet p-5 text-sm text-ink-soft">아직 가져온 공고가 없어요. 공고를 가져오면 문항과 마감일을 여기에서 볼 수 있어요.</p>
    )}
  </section>
  ```
- [ ] 오른쪽 열(`<div className="flex flex-col gap-8">` 이하)은 한 글자도 바꾸지 않는다.

**4. 리다이렉트**
- [ ] `next.config.ts`에 `redirects()`를 추가한다(4절).
- [ ] `src/components/redirect-on-mount.tsx`를 만든다.
- [ ] `src/app/(app)/applications/page.tsx` 내용을 모두 바꾼다.
  - `metadata = { title: "지원 현황으로 이동" }`.
  - `<div className="mx-auto flex max-w-3xl flex-col gap-6">` 안에 `PageHeader`(3절의 제목과 설명, `actions={<LinkButton href="/overview" variant="primary">지원 현황으로 이동</LinkButton>}`)와 `<RedirectOnMount href="/overview" />`를 둔다.
  - 파일 머리에 JSDoc을 단다. 내용: "일반 빌드·dev·Vercel·Docker에서는 next.config.ts의 redirects가 먼저 처리하고, 이 화면은 정적 미리보기에서만 보인다."

**5. 링크·메뉴**
- [ ] `workspace-navigation.ts`: `/applications` 항목과 `FileText` import를 지운다.
- [ ] `app-sidebar.tsx`: `active` 조건 한 줄과 주석을 더한다. NAV 배열과 라벨은 A의 영역이라 손대지 않는다.
- [ ] `workspace.tsx` 경로 표시: `href="/applications"`를 `"/overview"`로, 글자 "지원서"를 "지원 현황"으로 바꾼다.
- [ ] `answer-progress.ts` L12 주석: "지원서 목록과"를 "지원 현황의 지원서 목록과"로 바꾼다.
- [ ] `git grep -n '"/applications"' -- apps/web/src` 결과가 0줄인지 확인한다.

**6. 테스트와 문서**
- [ ] `tests/browser/overview.spec.mjs`를 만든다(6절).
- [ ] `docs/02-ui-design.md`를 고친다.
  - `/overview` 행: "지원 현황: 진행 중인 지원서를 마감 순서로(문항 제목과 분량 상태, 지원 상태, 상태별 이동 버튼: 이어 쓰기·검토하기·답변 보기), 경험 보관함 요약, 결과"
  - `/applications` 행: "`/overview`로 이동(지원서 목록은 지원 현황에 합침). 정적 미리보기(`STATIC_EXPORT=1`)에서는 안내와 링크를 보여 주고 바로 이동"
  - "### 모바일" 문단 끝에 추가: "지원 현황의 지원서 목록은 휴대폰에서 카드처럼 위아래로 쌓여(마감 → 회사·문항 → 상태·버튼) 옆으로 밀지 않아도 됩니다."

**커밋 계획**
- 커밋 1 "Fold the application list into the overview": 단계 1~5.
- 커밋 2 "Test the merged overview and update the screen list": 단계 6, 그리고 검증을 마친 뒤.
- 커밋 끝의 attribution 줄은 구현 세션의 지침을 따른다.

## 6. 테스트

**단위 테스트 `src/lib/posting-list.test.ts`**
- 형식은 기존 테스트와 같이 `node:test`와 `assert/strict`를 쓴다.
- import는 `./mock-data.ts`, `./posting-list.ts`다.
- 검사할 것:
  1. `sortByDeadline(postings)`의 id 순서가 `["nuri-backend","hanbit-frontend","moa-intern","sakura-web"]`이고, 원본 배열 순서는 바뀌지 않는다.
  2. `postingAction`:
     - draft, D-1 → `{label:"이어 쓰기", ariaLabel:"누리소프트 지원서 이어 쓰기", primary:true}`
     - ready, D-6 → "검토하기", `primary:false`
     - ready, D-3 → `primary:true`
     - submitted, D-1 → "답변 보기", `primary:false`
     - passed → "답변 보기"
  3. `STATUS_LABEL`의 값 4개가 맞다. `shortDeadline("12월 2일 (수) 18:00")`이 `"12월 2일"`, `shortDeadline("12월 11일 (금)")`이 `"12월 11일"`이다.

**E2E `tests/browser/overview.spec.mjs`**
- 기대값은 목데이터에서 실제로 계산한 값이다. 예: 한빛테크 문항 상태는 495 / 700자, 아직 비어 있어요, 3자 초과.
```js
import { expect, test } from "@playwright/test";

test("지원서 목록 주소는 지원 현황으로 옮겨지고 메뉴에서 빠진다", async ({page}) => {
  await page.goto("/applications");
  await expect(page).toHaveURL(/\/overview$/);
  const menu = page.getByRole("navigation", {name:"주 메뉴"});
  await expect(menu.getByRole("link", {name:"지원 현황"})).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", {name:"지원서 목록"})).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("navigation", {name:"플랫폼 주요 기능"}).getByRole("link", {name:"지원 현황"})).toBeVisible();
  await expect(page.getByRole("link", {name:"지원서 목록"})).toHaveCount(0);
});

test("지원 현황은 모든 공고를 마감 순서로 문항 상태·다음 할 일과 함께 보여 준다", async ({page}) => {
  await page.goto("/overview");
  const list = page.getByRole("region", {name:"진행 중인 지원서"});
  await expect(list.getByRole("heading", {level:3})).toHaveText(["누리소프트", "한빛테크", "모아페이", "Sakura Systems"]);
  const hanbit = list.getByRole("listitem").filter({has: page.getByRole("heading", {name:"한빛테크"})});
  for (const text of ["지원 동기와 입사 후 목표", "495 / 700자", "가장 어려웠던 기술 문제", "아직 비어 있어요", "3자 초과", "작성 중"]) await expect(hanbit).toContainText(text);
  await expect(list.getByRole("link", {name:"모아페이 지원서 검토하기"})).toHaveAttribute("href", "/applications/moa-intern");
  await list.getByRole("link", {name:"한빛테크 지원서 이어 쓰기"}).click();
  await expect(page).toHaveURL(/\/applications\/hanbit-frontend$/);
  await expect(page.getByRole("navigation", {name:"주 메뉴"}).getByRole("link", {name:"지원 현황"})).toHaveAttribute("aria-current", "page");
  await page.getByRole("navigation", {name:"경로"}).getByRole("link", {name:"지원 현황"}).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test.describe("휴대폰", () => {
  test.use({viewport:{width:390, height:844}});
  test("지원 현황 목록이 옆으로 넘치지 않는다", async ({page}) => {
    await page.goto("/overview");
    await expect(page.getByRole("heading", {name:"한빛테크"})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
```

**실행 명령**
- 위치는 `/home/claude/intro/apps/web`이다.
- 순서를 지킨다. 정적 빌드가 `.next`를 덮어쓰므로 일반 빌드 확인을 먼저 끝낸다.
```
npm run lint && npm test && npx next typegen && npx tsc --noEmit && npm run build
npx next start -p 3200 > /tmp/next-start.log 2>&1 & PID=$!; sleep 6; \
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://127.0.0.1:3200/applications; \
  curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3200/applications/hanbit-frontend; \
  curl -s http://127.0.0.1:3200/overview | grep -c "진행 중인 지원서"; kill $PID
STATIC_EXPORT=1 npx next build
grep -c "지원서 목록은 지원 현황으로 옮겼어요" out/applications/index.html
ls out/applications/hanbit-frontend/index.html out/overview/index.html
npx playwright test tests/browser/overview.spec.mjs
npm run test:e2e
```
- 기대 결과:
  - 첫 curl: `307 http://127.0.0.1:3200/overview`
  - 둘째 curl: `200`
  - 셋째 curl과 정적 빌드 grep: 1 이상
- Playwright 브라우저 내려받기는 이 환경에서 막혀 있다. e2e는 리드가 준비한 설정으로 실행한다(공통 규칙의 "브라우저 테스트" 참고). 그래도 못 돌리면 "미실행(사유)"로 보고하고 위 curl 확인으로 대신한다. CI(`.github/workflows/ci.yml`)는 lint, test, build만 돌린다.

## 7. 완료 기준

- [ ] 사이드바와 랜딩 헤더에 "지원서 목록"이 없다.
- [ ] `/overview`와 `/applications/*`에서 사이드바 "지원 현황"이 `aria-current="page"`다.
- [ ] `/overview` 목록:
  - 공고 4개가 D-day 오름차순으로 나온다.
  - 각 행에 문항 제목과 상태 글자, 지원 상태 칩, 상태별 버튼(접근 이름 포함)이 있다.
  - 목록에 `ManuscriptMeter`와 "전체 보기"가 없고, "공고 가져오기" 링크가 있다.
- [ ] 오른쪽 열(경험 보관함, 데이터 보호, 결과)은 A 브랜치 대비 diff가 0이다.
- [ ] 390px 폭에서 가로 넘침이 0이다.
- [ ] `/applications`는 dev와 `next start`에서 307로 `/overview`에 간다.
- [ ] `/applications/hanbit-frontend`는 200이고, 경로 표시는 "지원 현황 / 한빛테크"다.
- [ ] 정적 미리보기에서 `out/applications/index.html`에 안내 문구와 `/overview` 링크가 있고, 작성실 HTML 파일이 있다.
- [ ] `git grep -n '"/applications"' -- apps/web/src` 결과가 0줄이다.
- [ ] lint(오류 0, 새 경고 0), `npm test`, typecheck, `next build`가 통과한다.
- [ ] e2e 3개와 기존 스위트가 통과한다. 실행하지 못했다면 사유를 보고한다.
- [ ] `docs/02-ui-design.md`가 갱신됐다.

## 8. 위험·주의점

1. 페이지에서 `redirect()`나 `permanentRedirect()`를 쓰지 않는다. 정적 미리보기에서 빈 화면이 된다.
2. `redirects()`는 정적 빌드가 아닐 때의 분기 안에만 둔다. 밖에 두면 정적 빌드에서 경고만 나고 동작하지 않는다.
3. `applications/page.tsx`를 삭제하지 않는다. `[id]`는 손대지 않는다.
4. A와 겹치는 파일. B는 A 위에서 시작하므로 줄 번호 대신 내용으로 찾는다.
   - `app-sidebar.tsx`: A는 라벨을, B는 `active` 식 한 줄만 바꾼다.
   - `docs/02-ui-design.md`: A는 `/dashboard` 행을, B는 `/overview`·`/applications` 행과 모바일 문장을 바꾼다.
   - `package.json` test 스크립트: 덧붙이기만 한다.
   - A가 overview 인사 문장(이름 표시)을 바꿨다면 그대로 둔다.
5. C와 겹치는 부분. C의 설계가 전제로 삼아야 할 사실이다.
   - B 이후 목록에는 원고지 미터, "문항 n/m 완료" 문장, `postingProgress()`가 없다. 필요하면 `answerProgress().tone`으로 다시 만든다.
   - 피드백 UI는 `PostingRow`의 `detail`에 넣는다. `PostingRow`는 서버 컴포넌트로 유지한다.
   - C가 `overview/page.tsx`에서 데이터 보호 섹션과 lucide import를 지운다.
   - B 이후 /overview에 남는 막대 시각 요소는 경험 보관함 블록의 역량 막대뿐이다.
6. D와 겹치는 부분.
   - 오른쪽 경험 보관함 블록은 B가 건드리지 않는다.
   - `PostingRow`의 상태·버튼 열에 버튼을 더할 때는 기존 주 버튼을 첫째로 둔다. `detail`을 C와 함께 쓰면 fragment로 묶는다.
   - `lib/posting-list.ts`의 라벨과 정렬 함수를 재사용할 수 있다.
7. e2e 기대값은 목데이터 값(순서, "495 / 700자", "3자 초과")에 묶여 있다. 이후 기능이 목데이터를 바꾸면 이 테스트도 함께 고친다.
8. "제출 준비" 칩의 초록(grid) 색은 `globals.css`의 원칙(초록은 글자수 미터 전용)과 어긋난다. 기존 표현이라 B는 유지한다.
9. 307은 브라우저가 영구 캐시하지 않는다. 통합이 확정되면 나중에 `permanent: true`로 바꿔도 된다.
10. 정적 미리보기는 `trailingSlash: true`라 실제 주소가 `/overview/`다. `Link`와 `router.replace`가 알아서 맞춘다.
11. `npm run dev`가 `AGENTS.md`를 다시 쓰는 경우가 있다. 지금 내용은 생성되는 블록과 같아 보통 바뀌지 않는다. 바뀌면 그 파일 안내대로 커밋한다.

### 구현에 중요한 파일
- apps/web/src/app/(app)/overview/page.tsx
- apps/web/src/components/overview/posting-row.tsx (새 파일)
- apps/web/src/lib/posting-list.ts (새 파일)
- apps/web/next.config.ts
- apps/web/src/app/(app)/applications/page.tsx
