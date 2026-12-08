/**
 * UI 시안용 목데이터. 회사·인물은 모두 가상입니다.
 * 실제 연동 시 apps/api(Django)의 /api/v1/* 응답으로 교체합니다(src/lib/api.ts).
 */
import type { CountRule, LimitBasis } from "@/lib/text-rules";

export type SourceSite = "saramin" | "jobkorea" | "wanted" | "company" | "mynavi" | "other";

export const SOURCE_LABEL: Record<SourceSite, string> = {
  saramin: "사람인",
  jobkorea: "잡코리아",
  wanted: "원티드",
  company: "기업 채용 페이지",
  mynavi: "マイナビ",
  other: "기타",
};

export type ExperienceKind = "project" | "work" | "activity" | "award" | "education";

export const KIND_LABEL: Record<ExperienceKind, string> = {
  project: "프로젝트",
  work: "인턴·경력",
  activity: "대외활동·동아리",
  award: "수상",
  education: "교육·연구",
};

export interface Experience {
  id: string;
  kind: ExperienceKind;
  title: string;
  period: string;
  tags: string[];
  star: { situation: string; task: string; action: string; result: string };
  usedIn: number;
}

export interface Question {
  id: string;
  prompt: string;
  short: string;
  limit: { max: number; basis: LimitBasis };
  rule: CountRule;
  body: string;
  cited: { experienceId: string; quote: string }[];
}

export interface Keyword {
  label: string;
  terms: string[];
}

export interface PostingStack {
  required: string[];
  preferred: string[];
}

export interface Posting {
  id: string;
  /** 인재상 문장(공고 원문 한 줄을 쉼표로 나눈 것). 없으면 비워 둔다. */
  talent?: string[];
  /** 필수·우대 기술. 없으면 비워 둔다. */
  stack?: PostingStack;
  company: string;
  role: string;
  source: SourceSite;
  dday: number;
  deadline: string;
  status: "draft" | "ready" | "submitted" | "passed";
  keywords: Keyword[];
  questions: Question[];
}

export const persona = { name: "김지원", firstName: "지원", school: "한빛대학교 컴퓨터공학과 4학년" };

export const experiences: Experience[] = [
  {
    id: "exp-intern",
    kind: "work",
    title: "물류 스타트업 프론트엔드 인턴",
    period: "2025.07 – 2025.12",
    tags: ["성능 개선", "협업", "React"],
    star: {
      situation: "배차 담당자가 쓰는 관제 대시보드가 첫 화면을 띄우는 데 4초 넘게 걸려, 아침 배차 시간마다 불만이 쌓였습니다.",
      task: "인턴 기간 동안 대시보드 첫 화면 표시 시간을 2초 이내로 줄이는 과제를 맡았습니다.",
      action:
        "렌더링을 프로파일링해 한 번에 2천 개가 넘는 행을 그린다는 원인을 찾고, 가상 스크롤과 메모이제이션을 적용했습니다. 백엔드 팀과는 API 응답을 화면 단위로 나누기로 합의했습니다.",
      result: "첫 화면 표시 시간이 4.2초에서 1.6초로 줄었고, 담당자 설문에서 '느리다'는 응답이 절반 아래로 내려갔습니다.",
    },
    usedIn: 3,
  },
  {
    id: "exp-hackathon",
    kind: "activity",
    title: "교내 해커톤 팀장 — 무장애 지도 서비스",
    period: "2025.05",
    tags: ["접근성", "리더십", "문제해결"],
    star: {
      situation: "휠체어 사용자에게 필요한 경사로·엘리베이터 정보가 지도 앱마다 흩어져 있었습니다.",
      task: "4인 팀의 팀장으로 36시간 안에 시연 가능한 서비스를 완성해야 했습니다.",
      action:
        "스크린 리더 사용자 두 명을 인터뷰해 요구사항을 정하고, 모든 기능을 키보드만으로 쓸 수 있게 설계했습니다. 3시간마다 10분씩 진행 상황을 맞췄습니다.",
      result: "참가 28개 팀 중 우수상을 받았고, 인터뷰에 참여한 사용자가 시연에서 길 찾기에 성공했습니다.",
    },
    usedIn: 2,
  },
  {
    id: "exp-club",
    kind: "project",
    title: "동아리 행사 신청 시스템 재구축",
    period: "2024.09 – 2024.11",
    tags: ["문제해결", "Next.js", "데이터"],
    star: {
      situation: "구글폼으로 받던 행사 신청이 중복·누락돼 운영진이 매번 엑셀을 손으로 맞췄습니다.",
      task: "운영진 3명이 쓰는 신청·확정 흐름을 웹으로 옮기는 일을 혼자 맡았습니다.",
      action: "Next.js로 신청 페이지와 관리자 화면을 만들고, 정원을 넘기면 자동으로 대기 순번을 매기게 했습니다.",
      result: "신청 확정까지 걸리던 시간이 평균 3일에서 당일로 줄었고, 두 학기째 그대로 쓰이고 있습니다.",
    },
    usedIn: 1,
  },
  {
    id: "exp-study",
    kind: "activity",
    title: "알고리즘 스터디 운영",
    period: "2024.03 – 2024.06",
    tags: ["협업", "꾸준함"],
    star: {
      situation: "스터디 출석률이 3주 차부터 절반으로 떨어졌습니다.",
      task: "운영자로서 12주 과정을 끝까지 이어가야 했습니다.",
      action: "문제 난이도를 세 단계로 나누고, 매주 한 명이 자기 풀이를 발표하는 방식으로 바꿨습니다.",
      result: "8명 중 7명이 12주를 끝까지 마쳤습니다.",
    },
    usedIn: 1,
  },
  {
    id: "exp-lab",
    kind: "education",
    title: "학부 연구생 — 문의 문서 분류 모델",
    period: "2025.01 – 2025.06",
    tags: ["데이터", "문제해결"],
    star: {
      situation: "고객 문의 문서를 사람이 직접 분류하느라 하루 2시간이 들었습니다.",
      task: "분류 모델의 F1 점수를 높이는 실험을 맡았습니다.",
      action: "라벨 오류를 찾아 정리하고, 문장 길이에 따라 데이터를 다시 나눠 학습했습니다.",
      result: "F1이 0.78에서 0.85로 올랐습니다.",
    },
    usedIn: 0,
  },
];

const HANBIT_Q1 = `한빛테크의 관제 화면은 현장에서 하루에도 수천 번 새로 고쳐집니다. 저는 그 화면을 쓰는 사람이 기다리지 않게 만드는 일을 하고 싶어 지원했습니다.

물류 스타트업에서 인턴으로 일할 때, 배차 담당자들이 대시보드가 뜨기까지 4초 넘게 기다린다는 이야기를 들었습니다. 렌더링을 프로파일링해 보니 한 번에 2천 개가 넘는 행을 그리고 있었습니다. 가상 스크롤과 메모이제이션을 적용하고 백엔드 팀과 API 응답을 화면 단위로 나누자, 첫 화면 표시 시간이 1.6초로 줄었습니다. 이때 성능 개선은 숫자 뒤에서 기다리는 사람을 보는 일이라는 것을 배웠습니다.

해커톤에서는 휠체어 사용자를 위한 무장애 지도를 만들며 모든 기능을 키보드만으로 쓸 수 있게 설계했습니다. 접근성은 나중에 붙이는 기능이 아니라 처음부터 정하는 기본값이어야 한다고 생각합니다.

입사 후에는 관제 화면의 응답 속도와 접근성을 함께 재는 기준을 만들고, 현장의 불편을 지표로 바꾸는 프론트엔드 개발자로 성장하겠습니다.`;

const HANBIT_Q3 = `해커톤 팀장을 맡았을 때, 기획을 맡은 팀원과 개발을 맡은 팀원이 첫날 밤부터 부딪혔습니다. 기획 쪽은 기능을 더 넣자고 했고, 개발 쪽은 남은 24시간으로는 지금 기능도 벅차다고 맞섰습니다.

저는 누가 맞는지 정하기보다 판단 기준을 먼저 세우자고 제안했습니다. 인터뷰한 스크린 리더 사용자 두 명이 가장 불편하다고 꼽은 문제를 기준으로 기능마다 점수를 매겼고, 점수가 낮은 기능은 발표에서 다음 단계로 보여 주기로 했습니다. 팀원들은 자기 의견이 버려진 것이 아니라 순서가 정해진 것이라고 받아들였습니다.

이후에는 3시간마다 10분씩 서서 진행 상황을 맞추는 시간을 두었습니다. 막힌 부분을 일찍 꺼내 놓으니 막바지에 생기던 충돌이 눈에 띄게 줄었고, 계획한 핵심 기능을 모두 시연해 28개 팀 중 우수상을 받았습니다.

알고리즘 스터디를 운영할 때도 같은 방식을 썼습니다. 의견이 갈릴 때 사람 대신 기준을 두고 이야기하면 결정이 빨라지고, 결정 뒤 앙금도 적다는 것을 배웠습니다.`;

const NURI_Q1 = `저는 불편을 그냥 넘기지 못하는 개발자입니다. 동아리 행사 신청을 구글폼으로 받던 시절, 중복과 누락 때문에 운영진이 매번 엑셀을 손으로 맞추는 모습을 보고 신청 시스템을 직접 만들었습니다. 정원을 넘기면 대기 순번이 자동으로 매겨지도록 설계했고, 신청 확정까지 걸리던 시간이 평균 3일에서 당일로 줄었습니다. 이 시스템은 두 학기째 그대로 쓰이고 있습니다.`;

export const postings: Posting[] = [
  {
    id: "hanbit-frontend",
    talent: ["현장 사용자의 불편을 끝까지 파고드는 사람", "동료와 기준을 맞추며 협업하는 사람", "접근성을 기본값으로 생각하는 사람"],
    stack: { required: ["React", "TypeScript"], preferred: ["웹 접근성", "데이터 시각화", "Next.js"] },
    company: "한빛테크",
    role: "프론트엔드 개발자 (신입)",
    source: "saramin",
    dday: 3,
    deadline: "12월 2일 (수) 18:00",
    status: "draft",
    keywords: [
      { label: "성능 최적화", terms: ["성능"] },
      { label: "웹 접근성", terms: ["접근성"] },
      { label: "협업", terms: ["백엔드 팀과", "협업", "팀원"] },
      { label: "React", terms: ["React", "리액트"] },
      { label: "데이터 시각화", terms: ["시각화"] },
    ],
    questions: [
      {
        id: "q1",
        short: "지원 동기와 입사 후 목표",
        prompt: "한빛테크에 지원한 동기와 입사 후 이루고 싶은 목표를 작성해 주세요.",
        limit: { max: 700, basis: "with_spaces" },
        rule: { newline: "lf" },
        body: HANBIT_Q1,
        cited: [
          { experienceId: "exp-intern", quote: "첫 화면 표시 시간이 1.6초로 줄었습니다." },
          { experienceId: "exp-hackathon", quote: "모든 기능을 키보드만으로 쓸 수 있게 설계했습니다." },
        ],
      },
      {
        id: "q2",
        short: "가장 어려웠던 기술 문제",
        prompt: "직무와 관련된 경험 중 가장 어려웠던 문제와 해결 과정을 구체적으로 작성해 주세요.",
        limit: { max: 1000, basis: "with_spaces" },
        rule: { newline: "lf" },
        body: "",
        cited: [],
      },
      {
        id: "q3",
        short: "협업 중 의견 충돌 해결",
        prompt: "협업 과정에서 의견 충돌을 해결한 경험을 작성해 주세요.",
        limit: { max: 500, basis: "with_spaces" },
        rule: { newline: "crlf" },
        body: HANBIT_Q3,
        cited: [
          { experienceId: "exp-hackathon", quote: "3시간마다 10분씩 서서 진행 상황을 맞추는 시간을 두었습니다." },
          { experienceId: "exp-study", quote: "알고리즘 스터디를 운영할 때도 같은 방식을 썼습니다." },
        ],
      },
    ],
  },
  {
    id: "nuri-backend",
    talent: ["불편을 그냥 넘기지 않는 문제 해결형 인재", "데이터 모델을 꼼꼼히 설계하는 사람"],
    stack: { required: ["Python", "SQL"], preferred: ["Django", "Docker"] },
    company: "누리소프트",
    role: "백엔드 개발자",
    source: "jobkorea",
    dday: 1,
    deadline: "11월 30일 (월) 23:59",
    status: "draft",
    keywords: [
      { label: "Python", terms: ["Python", "파이썬"] },
      { label: "데이터 모델링", terms: ["설계"] },
      { label: "문제 해결", terms: ["불편"] },
    ],
    questions: [
      {
        id: "q1",
        short: "자기소개",
        prompt: "자신을 소개해 주세요. (600바이트 이내, 한글 2바이트)",
        limit: { max: 600, basis: "bytes" },
        rule: { encoding: "cp949", newline: "crlf" },
        body: NURI_Q1,
        cited: [{ experienceId: "exp-club", quote: "신청 확정까지 걸리던 시간이 평균 3일에서 당일로 줄었습니다." }],
      },
      {
        id: "q2",
        short: "입사 후 포부",
        prompt: "입사 후 3년 안에 이루고 싶은 목표를 작성해 주세요.",
        limit: { max: 600, basis: "with_spaces" },
        rule: { newline: "lf" },
        body: "",
        cited: [],
      },
    ],
  },
  {
    id: "moa-intern",
    talent: ["빠르게 배우고 성장하는 사람", "사용자 관점에서 생각하는 사람"],
    stack: { required: ["TypeScript", "React"], preferred: ["Next.js"] },
    company: "모아페이",
    role: "웹 개발 인턴",
    source: "wanted",
    dday: 6,
    deadline: "12월 5일 (토) 12:00",
    status: "ready",
    keywords: [{ label: "TypeScript", terms: ["TypeScript"] }],
    questions: [
      {
        id: "q1",
        short: "지원 동기",
        prompt: "모아페이 인턴십에 지원한 이유를 알려 주세요.",
        limit: { max: 250, basis: "with_spaces" },
        rule: {},
        body: NURI_Q1,
        cited: [],
      },
    ],
  },
  {
    id: "sakura-web",
    talent: ["チームで成果を出せる人", "挑戦を楽しめる人"],
    stack: { required: ["JavaScript"], preferred: ["React", "AWS"] },
    company: "Sakura Systems",
    role: "Webエンジニア(新卒)",
    source: "mynavi",
    dday: 12,
    deadline: "12월 11일 (금)",
    status: "draft",
    keywords: [{ label: "チーム開発", terms: ["チーム"] }],
    questions: [
      {
        id: "q1",
        short: "学生時代に力を入れたこと",
        prompt: "学生時代に最も力を入れたことを教えてください。",
        limit: { max: 400, basis: "with_spaces" },
        rule: { encoding: "shift_jis" },
        body: "",
        cited: [],
      },
      {
        id: "q2",
        short: "志望動機",
        prompt: "当社を志望する理由を教えてください。",
        limit: { max: 400, basis: "with_spaces" },
        rule: { encoding: "shift_jis" },
        body: "",
        cited: [],
      },
    ],
  },
];

export const recentResults = [
  { company: "다온헬스", role: "프론트엔드 개발자", result: "서류 합격" },
  { company: "리버랩스", role: "웹 개발자", result: "결과 대기" },
];

export const securityState = {
  passkeys: [{ name: "MacBook Air (Touch ID)", added: "2026.09.14", lastUsed: "오늘 09:12" }],
  socials: [
    { provider: "카카오", connected: true },
    { provider: "Google", connected: false },
    { provider: "네이버", connected: false },
  ],
  sessions: [
    { device: "이 기기", detail: "macOS, Chrome", place: "서울", lastSeen: "지금 사용 중", current: true },
    { device: "iPhone", detail: "홈 화면 앱(PWA)", place: "서울", lastSeen: "어제 22:40", current: false },
  ],
  accessLog: [
    { when: "오늘 09:31", what: "AI 초안 생성", target: "한빛테크 문항 1", who: "본인" },
    { when: "오늘 09:14", what: "경험 수정", target: "물류 스타트업 프론트엔드 인턴", who: "본인" },
    { when: "어제 22:41", what: "로그인", target: "iPhone, 패스키", who: "본인" },
    { when: "11월 20일", what: "전체 내보내기", target: "JSON 파일", who: "본인" },
  ],
};

export function getPosting(id: string): Posting | undefined {
  return postings.find((p) => p.id === id);
}

export function getExperience(id: string): Experience | undefined {
  return experiences.find((e) => e.id === id);
}

export function ruleChips(q: Question): string[] {
  const chips = [q.limit.basis === "bytes" ? "바이트 제한" : q.limit.basis === "words" ? "단어 수 제한" : q.limit.basis === "with_spaces" ? "공백 포함" : "공백 제외"];
  chips.push(q.rule.newline === "crlf" ? "줄바꿈 2자" : "줄바꿈 1자");
  if (q.rule.encoding === "cp949") chips.push("한글 2바이트");
  if (q.rule.encoding === "shift_jis") chips.push("Shift_JIS");
  return chips;
}
