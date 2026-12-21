# 디자인 시스템 (웹)

살아 있는 카탈로그: 앱을 띄우고 `/design`을 열면 모든 컴포넌트를 볼 수 있다(검색 엔진에는 노출하지 않는다).
토큰 정의는 `apps/web/src/app/globals.css`의 `@theme`, 토큰 표는 [02-ui-design.md](../02-ui-design.md)에 있다.

## 만들기 전에
1. `/design`에 맞는 컴포넌트가 있으면 그것을 쓴다. 비슷한 스타일을 새로 쓰지 않는다.
2. 없으면 컴포넌트를 추가하고 `/design`에 예시를 넣는다. 그 뒤에 화면에서 쓴다.

## 컴포넌트
| 파일 | 내용 |
|---|---|
| `components/ui.tsx` | Button, LinkButton, Chip, DDay, AiMark, PageHeader, SectionTitle |
| `components/ui-feedback.tsx` | Alert(`layout="banner"`로 화면 상단 배너) |
| `components/ui-form.tsx` | Field, Input, Select, Textarea |
| `components/ui-overlay.tsx` | Modal, ToastProvider·useToast, Skeleton, Tabs |
| `components/confirmation-dialog.tsx` | 되돌릴 수 없는 선택의 확인 창 |
| `components/dropdown.tsx` | 목록 선택 |

## 규칙
- **색**: 하드코딩 hex 대신 토큰(`text-ink`, `bg-danger-wash` 등)만 쓴다. 초록(`grid`)은 글자수 미터, 형광펜(`mark`)은 공고 키워드 전용이다. 오류·완료 같은 상태는 `danger/warn/ok/info`를 쓴다.
- **반경**: 카드 `rounded-sheet`(14), 버튼·입력 `rounded-control`(8), 칩 `rounded-chip`(6). `rounded-lg`, `rounded-full`을 새로 쓰지 않는다(아바타·점 같은 원형 제외).
- **간격**: Tailwind 기본 스케일(4px 단위)을 그대로 쓴다. 임의 값(`p-[13px]`)은 쓰지 않는다.
- **글꼴**: 인터페이스는 산세리프, 사용자가 쓴 글은 `.prose-writing`(세리프)만 쓴다.
- **그림자**: 떠 있는 것(메뉴·토스트·모달)에만 `shadow-float`. 카드는 선으로 나눈다.
- **알림 선택**: 사용자가 해야 할 일이 있으면 `Alert`, 방금 한 일의 결과만 알리면 Toast. `danger`·`warning`은 `role="alert"`, 나머지는 `role="status"`로 자동 지정된다. 색만으로 전달하지 않도록 아이콘과 제목이 항상 함께 나온다.
- **문구**: 제목에 요점(무슨 일이 일어났나), 본문에 이유와 할 일, 버튼은 동사로("카드 변경하기").
- **입력**: 항상 `Field`로 라벨·도움말·오류를 연결한다.
- **접근성**: `:focus-visible` 링을 지우지 않는다. 움직임은 `prefers-reduced-motion`을 따른다.

## 검증
- `npm run test:e2e -- design.spec.mjs`: 카탈로그의 role·키보드·포커스 동작과 화면 스냅샷(`tests/browser/design.spec.mjs-snapshots`).
- 스냅샷은 Linux에서 만들었다. 글꼴이나 컴포넌트를 의도해서 바꿨다면 `--update-snapshots`로 다시 만든다.
- 남은 이관 과제: `.action-solid`, `.text-action` 같은 옛 CSS 클래스를 Button/LinkButton으로 교체.
