/**
 * 경험 보관함 보드: 카드를 종류별 칸으로 나누고, 검색어로 거른다. 순수 모듈이다(노드 테스트 대상).
 * 공고와 비교하는 일은 vault-match.ts가 맡는다.
 */
import type { BankCard, SkillLevel } from "./vault-items.ts";

export type SectionKey = "experience" | "activity" | "skill" | "trait";
export type BoardSection = { key: SectionKey; cards: BankCard[] };

export const SECTION_ORDER: SectionKey[] = ["experience", "activity", "skill", "trait"];

export const SECTION_LABEL: Record<SectionKey, [string, string]> = {
  experience: ["경력·프로젝트", "Experience & projects"],
  activity: ["활동", "Activities"],
  skill: ["기술 스택", "Skills"],
  trait: ["성격·강점", "Strengths"],
};

const LEVEL_RANK: Record<SkillLevel, number> = { confident: 0, used: 1, learning: 2, "": 3 };

export function sectionOf(card: BankCard): SectionKey {
  if (card.kind === "career" || card.kind === "project") return "experience";
  return card.kind;
}

/**
 * 네 칸을 늘 같은 순서로 돌려준다(빈 칸도 포함). 칸 안은 저장 순서를 지키되,
 * 기술 스택만 자신 있는 것부터 보이게 수준 순으로 놓는다.
 */
export function boardSections(cards: BankCard[]): BoardSection[] {
  return SECTION_ORDER.map(key => {
    const members = cards.filter(card => sectionOf(card) === key);
    if (key === "skill") members.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
    return { key, cards: members };
  });
}

function fold(text: string): string {
  return text.normalize("NFKC").toLowerCase();
}

/** 검색어를 띄어쓰기로 나눠, 모든 낱말이 제목·부제·내용·태그·기간 어딘가에 있는 카드만 남긴다. */
export function searchCards(cards: BankCard[], query: string): BankCard[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return cards;
  return cards.filter(card => {
    const haystack = fold([card.title, card.subtitle, card.text, card.period, card.tags.join(" ")].join(" "));
    return words.every(word => haystack.includes(word));
  });
}
