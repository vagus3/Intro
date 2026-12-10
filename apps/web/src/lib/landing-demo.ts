/**
 * 랜딩의 보관함 비교 체험에 쓰는 가상 데이터. 순수 모듈이다(노드 테스트 대상).
 * 실제 보관함과 같은 비교 함수(matchPosting)를 쓰고, 서버·로그인은 쓰지 않는다. 모든 값은 가상이다.
 */
import { postings, type Posting } from "./mock-data.ts";
import { bankCards, type BankCard, type ResumeLike, type VaultItem, type VaultItemKind } from "./vault-items.ts";

function item(id: string, kind: VaultItemKind, title: string, extra: Partial<VaultItem> = {}): VaultItem {
  return { id, kind, title, detail: "", level: "", category: "", org: "", period: "", links: [], star: null, tags: [], updated: "", ...extra };
}

export const DEMO_RESUME: ResumeLike = {
  profile: { name: "" },
  entries: [{
    id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "2025.07 – 2025.12",
    action: "배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.",
    result: "첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.", links: [],
  }],
};

export const DEMO_ITEMS: VaultItem[] = [
  item("react", "skill", "React", { level: "confident" }),
  item("typescript", "skill", "TypeScript", { level: "used" }),
  item("python", "skill", "Python", { level: "learning" }),
  item("hackathon", "activity", "교내 해커톤 우수상", {
    category: "award", org: "한빛대학교", period: "2025.05",
    detail: "무장애 지도 서비스를 만들며 스크린 리더 사용자를 인터뷰하고, 모든 기능을 키보드로 쓸 수 있게 웹 접근성을 설계했어요.",
  }),
  item("teamwork", "trait", "기준을 먼저 맞추는 협업", { detail: "의견이 갈리면 판단 기준부터 정하고, 3시간마다 동료와 진행 상황을 맞췄어요." }),
];

export const DEMO_DEFAULT_REFS = ["entry:career-main", "item:react", "item:typescript"];

export const DEMO_POSTINGS: Posting[] = postings.filter(posting => posting.id === "hanbit-frontend" || posting.id === "nuri-backend");

export function demoCards(): BankCard[] {
  return bankCards(DEMO_RESUME, DEMO_ITEMS);
}
