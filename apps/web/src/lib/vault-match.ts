/**
 * 공고와 보관함 항목을 비교하고, AI 추천 요청·응답을 만든다. 순수 모듈이다(노드 테스트 대상).
 * AI 없이 보는 비교(matchPosting)와 서버로 보낼 내용(recommendRequest)은 같은 카드 목록을 쓴다.
 */
import type { Posting } from "./mock-data.ts";
import { CATEGORY_LABEL, LEVEL_LABEL, LIMITS, normalizeSkill, type BankCard, type CardKind } from "./vault-items.ts";

export type PostingTarget = {
  id: string;
  company: string;
  role: string;
  talent: string[];
  required: string[];
  preferred: string[];
  questions: string[];
  shorts: string[];
};

export type TermMatch = { term: string; matched: boolean; via: string[] };
export type MatchResult = {
  required: TermMatch[];
  preferred: TermMatch[];
  talent: TermMatch[];
  extraSkills: string[];
};

export function postingTarget(posting: Posting): PostingTarget {
  return {
    id: posting.id,
    company: posting.company,
    role: posting.role,
    talent: posting.talent ?? [],
    required: posting.stack?.required ?? [],
    preferred: posting.stack?.preferred ?? [],
    questions: posting.questions.map(question => question.prompt),
    shorts: posting.questions.map(question => question.short),
  };
}

/** 인재상 문장을 키워드 그룹으로 본다. 카드 글에 같은 그룹 말이 있으면 연결된 것으로 본다. */
const TALENT_GROUPS: string[][] = [
  ["협업", "협력", "팀워크", "소통", "커뮤니케이션", "동료", "팀", "チーム", "協働", "協力"],
  ["주도", "자기주도", "오너십", "책임", "능동", "자발", "主体"],
  ["도전", "새로운", "시도", "挑戦"],
  ["끈기", "끝까지", "꾸준", "인내", "집요", "粘り強"],
  ["문제 해결", "문제해결", "불편", "개선", "해결", "課題解決"],
  ["사용자", "고객", "현장", "ユーザー", "顧客"],
  ["성장", "학습", "배우", "배움", "成長"],
  ["꼼꼼", "정확", "세심", "설계", "丁寧"],
  ["접근성", "アクセシビリティ"],
];
const STOP_WORDS = ["사람", "인재", "분", "가진", "갖춘", "위해", "함께"];
const TRAILING_PARTICLE = /(을|를|이|가|은|는|의|에|와|과|으로|로|하는|있는|한)$/;

function cardText(card: BankCard): string {
  return [card.title, card.subtitle, card.text, card.tags.join(" ")].join(" ");
}

function talentHits(phrase: string, cards: BankCard[]): string[] {
  const groups = TALENT_GROUPS.filter(group => group.some(term => phrase.includes(term)));
  const terms = groups.flat().map(term => term.toLowerCase());
  if (terms.length) return cards.filter(card => terms.some(term => cardText(card).toLowerCase().includes(term))).map(card => card.ref);
  const tokens = phrase
    .split(/[\s,.·、]+/)
    .map(token => token.replace(TRAILING_PARTICLE, ""))
    .filter(token => token.length >= 2 && !STOP_WORDS.includes(token));
  return cards.filter(card => tokens.some(token => cardText(card).includes(token))).map(card => card.ref);
}

function skillHits(term: string, cards: BankCard[]): string[] {
  const key = normalizeSkill(term);
  const direct = cards.filter(card => card.kind === "skill" && normalizeSkill(card.title) === key).map(card => card.ref);
  if (key.length < 3) return direct;
  const elsewhere = cards
    .filter(card => card.kind !== "skill")
    .filter(card => normalizeSkill(cardText(card)).includes(key))
    .map(card => card.ref);
  return [...new Set([...direct, ...elsewhere])];
}

/** 공고 하나와 고른 카드들을 비교한다. AI를 쓰지 않는다. */
export function matchPosting(target: PostingTarget, cards: BankCard[]): MatchResult {
  const termOf = (term: string, hits: (t: string, c: BankCard[]) => string[]): TermMatch => {
    const via = hits(term, cards);
    return { term, matched: via.length > 0, via };
  };
  const required = target.required.map(term => termOf(term, skillHits));
  const preferred = target.preferred.map(term => termOf(term, skillHits));
  const talent = target.talent.map(phrase => termOf(phrase, talentHits));
  const wanted = new Set([...target.required, ...target.preferred].map(normalizeSkill));
  const extraSkills = cards
    .filter(card => card.kind === "skill" && !wanted.has(normalizeSkill(card.title)))
    .map(card => card.title);
  return { required, preferred, talent, extraSkills };
}

// --- AI 추천 ----------------------------------------------------------------

export type RecommendBody = {
  posting: { company: string; role: string; talent: string[]; required: string[]; preferred: string[]; questions: string[] };
  items: Array<{ id: string; kind: CardKind; title: string; text: string; period: string; tags: string[] }>;
  name?: string;
};

function promptText(card: BankCard): string {
  if (card.kind === "skill") return [LEVEL_LABEL[card.level][0], card.text].filter(Boolean).join(". ");
  if (card.kind === "activity") return `${CATEGORY_LABEL[card.category || "other"][0]} · ${card.subtitle}\n${card.text}`;
  if (card.kind === "career" || card.kind === "project") return [card.subtitle, card.action, card.result].join("\n");
  return card.text;
}

/** 고른 카드를 서버로 보낼 본문. 링크와 첨부는 보내지 않는다. 카드는 1~20개여야 한다. */
export function recommendRequest(target: PostingTarget, cards: BankCard[], name: string): RecommendBody {
  if (cards.length < 1 || cards.length > 20) throw new RangeError("cards must be 1-20");
  const per = Math.min(1500, Math.floor(12000 / cards.length));
  return {
    posting: {
      company: target.company.slice(0, 120),
      role: target.role.slice(0, 120),
      talent: target.talent.slice(0, 10).map(line => line.slice(0, 150)),
      required: target.required.slice(0, 15).map(term => term.slice(0, 40)),
      preferred: target.preferred.slice(0, 15).map(term => term.slice(0, 40)),
      questions: target.questions.slice(0, 10).map(question => question.slice(0, 300)),
    },
    items: cards.map(card => ({
      id: card.ref,
      kind: card.kind,
      title: (card.title.trim() || CARD_FALLBACK[card.kind]).slice(0, LIMITS.title),
      text: promptText(card).slice(0, per),
      period: card.period.slice(0, LIMITS.period),
      tags: card.tags.slice(0, 5).map(tag => tag.slice(0, 20)),
    })),
    ...(name ? { name: name.slice(0, 60) } : {}),
  };
}

const CARD_FALLBACK: Record<CardKind, string> = {
  career: "제목 없는 경력",
  project: "제목 없는 프로젝트",
  skill: "제목 없는 기술",
  trait: "제목 없는 강점",
  activity: "제목 없는 활동",
};

export type Relevance = "high" | "medium" | "low";
export type Recommendation = {
  fit_summary: string;
  per_item: Array<{ id: string; relevance: Relevance; how_to_use: string; target_question: number | null }>;
  gaps: string[];
  suggested_order: string[];
};

const RELEVANCE: Relevance[] = ["high", "medium", "low"];

/** 응답을 한 번 더 거른다. 요청에 없던 id, 모르는 relevance는 버린다. */
export function parseRecommendation(raw: unknown, ids: Set<string>): Recommendation {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const perItem: Recommendation["per_item"] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(data.per_item) ? data.per_item : []) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id : "";
    if (!ids.has(id) || seen.has(id) || !RELEVANCE.includes(row.relevance as Relevance)) continue;
    seen.add(id);
    perItem.push({
      id,
      relevance: row.relevance as Relevance,
      how_to_use: typeof row.how_to_use === "string" ? row.how_to_use.slice(0, 300) : "",
      target_question: Number.isInteger(row.target_question) ? (row.target_question as number) : null,
    });
  }
  const order = (Array.isArray(data.suggested_order) ? data.suggested_order : []).filter(
    (id, index, all): id is string => typeof id === "string" && ids.has(id) && all.indexOf(id) === index,
  );
  return {
    fit_summary: typeof data.fit_summary === "string" ? data.fit_summary.slice(0, 400) : "",
    per_item: perItem,
    gaps: (Array.isArray(data.gaps) ? data.gaps : [])
      .filter((gap): gap is string => typeof gap === "string" && gap.trim() !== "")
      .slice(0, 5)
      .map(gap => gap.slice(0, 200)),
    suggested_order: order,
  };
}

