# 이력서 데이터 설계

이력서 원본과 일본어판을 어디에 어떤 형식으로 저장하는지 정리합니다. 결정 배경은 [ADR-0007](../adr/0007-server-resume-storage.md)을 보세요.

## 저장 위치

| 데이터 | 로그아웃 | 로그인 |
|---|---|---|
| 이력서 원본 | localStorage `intro.resume.source.v1` | 서버 `ResumeDocument(kind="source")`. 화면은 메모리에만 두고 브라우저에 쓰지 않습니다. |
| 일본어판 | localStorage `intro.resume.ja.v1` | 서버 `ResumeDocument(kind="ja")` |
| 첨부 파일 | IndexedDB | IndexedDB(서버로 보내지 않음) |
| 로그인 전 브라우저 사본 | — | 기존 키에 남겨 두고, 사용자가 동의하면 올린 뒤 지웁니다. |

## 필드

| 필드 | 목적 | 일본어판 처리 | AI 전송 |
|---|---|---|---|
| name | 이름(한국어) | 인적 사항 칸은 번역하지 않고 원본 값을 씀 | 자리표시(NAME) |
| nameEn | 영문 이름 | 원본 값 | 자리표시(NAME_EN) |
| kana | 이름 읽기 | 원본 값 | 자리표시(NAME_KANA) |
| birthDate | 생년월일 | 원본 값 | 자리표시(BIRTH, 6가지 형식) |
| phone | 휴대폰 번호 | 원본 값 | 자리표시(PHONE) |
| email | 이메일 | 원본 값 | 자리표시(EMAIL) |
| postcode | 우편번호 | 원본 값 | 마스킹 목록에 없음 |
| region, city | 시·도, 시·군·구 | 원본 값 | 마스킹 목록에 없음(단독 값은 너무 일반적이라 넣지 않음) |
| addressDetail | 상세 주소 | 원본 값 | 자리표시(ADDRESS, 전체 주소 형태) |
| school, major | 학교, 전공 | 번역 | 본문으로 전송 |
| body, motivation | 자기소개서 본문, 지원 동기 | 번역 | 본문으로 전송 |
| portfolio | 포트폴리오 링크 | 원본 값 | 본문으로 전송 |
| entries[].title, role, period, action, result | 경력·프로젝트 항목 | 번역 | 본문으로 전송 |
| entries[].links | 항목별 링크 `{id, url}` | 원본 값 | 보내지 않음 |

첨부 파일은 어떤 경우에도 서버로 보내지 않습니다.

## 데이터 모델

```mermaid
erDiagram
    USER ||--o{ RESUMEDOCUMENT : "owns (kind=source|ja)"
    USER ||--o| PROFILE : "예약, 사용하지 않음"
    RESUMEDOCUMENT {
        uuid id PK
        uuid owner_id FK
        string kind "source|ja"
        int version
        bytes data_ct "SealedJSON 봉인"
        datetime updated_at
    }
```

- `ResumeDocument`는 `(owner, kind)`에 유니크 제약을 둡니다. 관리자 화면에는 등록하지 않습니다.
- 기존 `vault.Profile`은 바꾸지 않고 예약 모델로 둡니다.
- AAD는 `vault.resume|data|owner|pk`입니다. 행이나 사용자 사이에서 암호문을 옮길 수 없습니다.

## 문서 형식과 한도

원본(`source`): 평평한 프로필 키와 `entries` 배열.

```json
{
  "name": "홍길동",
  "birthDate": "1999-03-02",
  "entries": [
    {"id": "e1", "kind": "career", "title": "회사명", "role": "담당 업무", "period": "2024.01 - 2025.06", "action": "...", "result": "...", "links": [{"id": "l1", "url": "https://example.com"}]}
  ]
}
```

일본어판(`ja`): `{profile, entries, sources}`.

```json
{
  "profile": {"name": "...", "kana": "...", "body": "..."},
  "entries": {"<항목 키>": {"title": "...", "role": "...", "period": "...", "action": "...", "result": "..."}},
  "sources": {"<항목 또는 문항 키>": "<8자리 16진수>"}
}
```

| 항목 | 원본 | 일본어판 |
|---|---|---|
| 본문(body) | 20,000자 | 30,000자 |
| 지원 동기·행동·결과 | 4,000자 | 8,000자 |
| 항목 수 | 100 | 500(키) |
| 항목별 링크 | 20 | — |
| 문서 전체 요청 본문 | 512 KiB | 512 KiB |

원본 입력 한도 전체는 `lib/resume.ts`의 `profileLimits`에 있습니다. 일본어판은 번역 글이 원문보다 길 수 있어 한도를 크게 잡았습니다.

## API

| 메서드·경로 | 요청 | 응답 |
|---|---|---|
| `GET /api/v1/vault/resume/{kind}` | — | 200 `{kind, version, data, updated_at}`. 문서가 없으면 `version: 0`, `data: null`(404를 쓰지 않음). |
| `PUT /api/v1/vault/resume/{kind}` | `{version ≥ 0, data}` | 200, GET과 같은 형태 |

- `kind`는 `source`, `ja`만 받습니다. 그 밖은 404입니다.
- 선택 헤더 `X-Intro-Owner`는 클라이언트가 아는 세션 사용자 id입니다. 현재 사용자와 다르면 쓰지 않고 401 `owner_mismatch`를 돌려줍니다.
- 삭제 엔드포인트는 두지 않습니다. 탈퇴가 처리합니다.

### 오류 코드

| 상태 | 조건 | 메시지 |
|---|---|---|
| 413 | 요청 본문 512 KiB 초과 | "이력서가 너무 커요." |
| 422 | 문서 검증 실패 | "이력서 형식이 올바르지 않아요." 입력값은 메시지에 넣지 않음 |
| 409 | 낡은 버전, 문서 없는데 version 1, 문서 있는데 version 0 | `{"detail":"version_conflict"}` |
| 401 | `X-Intro-Owner` 불일치 | `owner_mismatch` |
| 429 | 사용자별 1분 120회 초과 | 저장 한도 |

저장 처리 순서: 행을 `select_for_update`로 잠그고, 없으면 `version=0`일 때만 `version=1`로 만들며(유니크 충돌은 409), 있으면 버전이 같을 때만 갱신하고 `version`을 1 올립니다.

## 동기화 상태

```mermaid
stateDiagram-v2
    [*] --> saved: 불러오기 성공
    [*] --> signed_out: 로그아웃 상태
    saved --> pending: 변경
    pending --> saving: 디바운스 1초 또는 최대 5초
    saving --> saved: 200
    saving --> conflict: 409
    saving --> offline: 네트워크·429·5xx
    saving --> rejected: 400·404·413·422
    offline --> saving: 재시도 2·5·15·30·60초
    conflict --> saved: 서버 값 채택 또는 이 화면 값으로 저장
    rejected --> pending: 변경
    saved --> signed_out: 로그아웃
    signed_out --> saved: 로그인 후 불러오기
```

- 불러오기 실패 뒤에는 `change`, `importLocal`이 저장하지 않습니다. 실패한 문서를 빈 값으로 덮어쓰지 않도록 합니다.
- 오프라인 실패의 재시도 간격은 `[2000, 5000, 15000, 30000, 60000]`ms입니다.

## 동의·로그아웃·탈퇴 규칙

- 로그인 전 브라우저 사본은 사용자가 "계정에 올리기"를 눌러야만 올라갑니다. 이 클릭이 동의입니다.
- 서버 모드에서는 이력서를 브라우저에 쓰지 않습니다. 로그아웃하면 이 브라우저에 이력서가 남지 않습니다. 단, 로그인 전 사본은 예외입니다.
- 저장하지 못한 변경은 `beforeunload` 경고와 로그아웃 확인 창으로 드러냅니다. 조용히 사라지지 않습니다.
- 탈퇴하면 계정과 로그인 정보, 패스키를 바로 지우고, 봉인에 쓰는 사용자 키를 먼저 파기해 백업에서도 복구할 수 없게 합니다. 이력서 문서는 함께 지워집니다.

## 감사·내보내기

- `vault.resume.create`: 문서를 만들 때마다 기록합니다. meta는 `{kind}`입니다.
- `vault.resume.update`: `cache.add("audit:resume:{pk}:{kind}", 1, 600)`이 True일 때만 기록합니다. 자동 저장이 잦아서 사용자와 문서당 10분에 한 번입니다. meta는 `{kind, version}`이고 내용은 넣지 않습니다.
- 내보내기(`export_my_data`)에는 `resume`(원본 데이터 또는 null)과 `resume_ja`가 들어갑니다.

## known_pii (AI 마스킹)

`vault/resume.py`의 `known_pii(user)`가 두 문서를 복호화해 자리표시 목록을 만듭니다. 복호화에 실패한 문서는 건너뜁니다.

| 문서 | 키 | 라벨 |
|---|---|---|
| source | name | NAME |
| source | nameEn | NAME_EN |
| source | kana | NAME_KANA |
| source | email | EMAIL |
| source | phone | PHONE |
| source | 전체 주소, addressDetail | ADDRESS |
| source | birthDate의 6가지 형식 | BIRTH |
| ja | profile.name | NAME |
| ja | profile.kana | NAME_KANA |

- 값은 trim하고, 2자 미만은 뺀 뒤 중복을 없앱니다.
- 번역(`ai/views.py`)과 초안 생성(`applications/stream.py`)이 이 목록을 씁니다. 번역에서 NAME은 `name_ja`로, 나머지는 원문으로 되돌립니다.
- 클라이언트는 번역을 시작하기 전에 원본을 먼저 저장해 서버가 최신 인적 사항을 알게 합니다.
