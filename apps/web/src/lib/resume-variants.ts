/**
 * 공고별 이력서: 넣을 항목과 순서, 공고별 문구, AI 메모. 기본 이력서는 바꾸지 않고 덮어쓰기만 저장한다.
 * 순수 모듈이다(노드 테스트 대상). 저장은 vault-store.ts가 맡는다.
 */
import { CATEGORY_LABEL, LEVEL_LABEL, LIMITS, parsePeriod, type BankCard } from "./vault-items.ts";

export type ResumeVariant = {
  id: string;
  posting: string;
  company: string;
  role: string;
  order: string[];
  body: string;
  motivation: string;
  /** entry id(접두어 없음) → 공고용 성과 문구 */
  results: Record<string, string>;
  /** 카드 ref(entry:… / item:…) → AI 메모 */
  tips: Record<string, string>;
  created: string;
  updated: string;
};

const REF = /^(entry|item):.+/;

function clip(value: unknown, limit: number): string {
  return typeof value === "string" ? value.slice(0, limit) : "";
}

function cleanRecord(value: unknown, keyLimit: number, valueLimit: number, count: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== "object") return out;
  for (const [key, text] of Object.entries(value as Record<string, unknown>)) {
    if (key.length > keyLimit || typeof text !== "string") continue;
    out[key] = text.slice(0, valueLimit);
    if (Object.keys(out).length === count) break;
  }
  return out;
}

function cleanVariant(raw: unknown): ResumeVariant | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.id !== "string" || typeof entry.posting !== "string" || !entry.posting) return null;
  const order: string[] = [];
  for (const ref of Array.isArray(entry.order) ? entry.order : []) {
    if (typeof ref === "string" && ref.length <= LIMITS.orderChars && REF.test(ref) && !order.includes(ref)) order.push(ref);
    if (order.length === LIMITS.order) break;
  }
  return {
    id: entry.id.slice(0, 64),
    posting: entry.posting.slice(0, 80),
    company: clip(entry.company, 120),
    role: clip(entry.role, 120),
    order,
    body: clip(entry.body, LIMITS.body),
    motivation: clip(entry.motivation, LIMITS.motivation),
    results: cleanRecord(entry.results, 80, LIMITS.resultChars, LIMITS.results),
    tips: cleanRecord(entry.tips, 80, LIMITS.tipChars, LIMITS.tips),
    created: clip(entry.created, 40),
    updated: clip(entry.updated, 40),
  };
}

/** 같은 공고의 이력서는 하나만 남기고, 최대 30개로 줄인다. */
export function cleanVariants(list: unknown): ResumeVariant[] {
  if (!Array.isArray(list)) return [];
  const out: ResumeVariant[] = [];
  for (const raw of list) {
    const variant = cleanVariant(raw);
    if (!variant || out.some(item => item.posting === variant.posting || item.id === variant.id)) continue;
    out.push(variant);
    if (out.length === LIMITS.variants) break;
  }
  return out;
}

export function readVariants(raw: string | null): ResumeVariant[] {
  try {
    return cleanVariants(JSON.parse(raw || "{}")?.variants);
  } catch {
    return [];
  }
}

export function serializeVariants(variants: ResumeVariant[]): string | null {
  return variants.length ? JSON.stringify({ variants }) : null;
}

/** 경력 → 프로젝트 → 활동(최근순) → 기술 순서. 강점은 기본으로 넣지 않는다. */
export function defaultOrder(cards: BankCard[]): string[] {
  const rank = (card: BankCard) => (card.kind === "career" ? 0 : card.kind === "project" ? 1 : card.kind === "activity" ? 2 : 3);
  const recency = (card: BankCard) => parsePeriod(card.period).end ?? 0;
  return cards
    .filter(card => card.kind !== "trait")
    .sort((a, b) => rank(a) - rank(b) || recency(b) - recency(a))
    .map(card => card.ref);
}

/** 보관함에서 고른 조합으로 만들 때의 순서: 기본 순서 뒤에, 고른 성격·강점도 그대로 넣는다. */
export function selectionOrder(cards: BankCard[]): string[] {
  return [...defaultOrder(cards), ...cards.filter(card => card.kind === "trait").map(card => card.ref)];
}

export function createVariant(
  target: { id: string; company: string; role: string },
  cards: BankCard[],
  now: string,
  variantId: string,
): ResumeVariant {
  return {
    id: variantId,
    posting: target.id,
    company: target.company,
    role: target.role,
    order: defaultOrder(cards),
    body: "",
    motivation: "",
    results: {},
    tips: {},
    created: now,
    updated: now,
  };
}

/** 한 칸 옮긴다. 끝에 닿았거나 없는 항목이면 그대로 둔다. */
export function moveRef(order: string[], ref: string, delta: -1 | 1): string[] {
  const index = order.indexOf(ref);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export type RecommendationLike = {
  suggested_order: string[];
  per_item: Array<{ id: string; how_to_use: string }>;
};

/** 추천 순서를 앞에 두고, 나머지는 기존 순서대로 뒤에 둔다. 문구는 바꾸지 않는다. AI 메모만 더한다. */
export function applyRecommendation(
  variant: ResumeVariant,
  recommendation: RecommendationLike,
  validRefs: Set<string>,
  now: string,
): ResumeVariant {
  const head = recommendation.suggested_order.filter((ref, index, all) => validRefs.has(ref) && all.indexOf(ref) === index);
  const tail = variant.order.filter(ref => !head.includes(ref));
  const tips = { ...variant.tips };
  for (const row of recommendation.per_item) {
    if (validRefs.has(row.id) && row.how_to_use) tips[row.id] = row.how_to_use.slice(0, LIMITS.tipChars);
  }
  return { ...variant, order: [...head, ...tail].slice(0, LIMITS.order), tips: cleanRecord(tips, 80, LIMITS.tipChars, LIMITS.tips), updated: now };
}

/** 지금 보관함과 이력서에 없는 항목을 뺀다(순서·메모·성과 문구). */
export function pruneRefs(variant: ResumeVariant, validRefs: Set<string>): ResumeVariant {
  const validEntries = new Set([...validRefs].filter(ref => ref.startsWith("entry:")).map(ref => ref.slice(6)));
  return {
    ...variant,
    order: variant.order.filter(ref => validRefs.has(ref)),
    tips: Object.fromEntries(Object.entries(variant.tips).filter(([ref]) => validRefs.has(ref))),
    results: Object.fromEntries(Object.entries(variant.results).filter(([id]) => validEntries.has(id))),
  };
}

export type Materialized = {
  body: string;
  bodyTailored: boolean;
  motivation: string;
  motivationTailored: boolean;
  sections: Array<{ ref: string; card: BankCard; result: string; resultTailored: boolean }>;
  missing: string[];
};

/** 공고용 이력서를 펼친다. 덮어쓴 글은 비어 있지 않을 때만 쓴다. */
export function materialize(
  variant: ResumeVariant,
  cards: BankCard[],
  base: { body: string; motivation: string },
): Materialized {
  const byRef = new Map(cards.map(card => [card.ref, card]));
  const sections: Materialized["sections"] = [];
  const missing: string[] = [];
  for (const ref of variant.order) {
    const card = byRef.get(ref);
    if (!card) {
      missing.push(ref);
      continue;
    }
    const tailored = card.kind === "career" || card.kind === "project" ? (variant.results[card.id] ?? "").trim() : "";
    sections.push({ ref, card, result: tailored || card.result, resultTailored: Boolean(tailored) });
  }
  const body = variant.body.trim();
  const motivation = variant.motivation.trim();
  return {
    body: body || base.body,
    bodyTailored: Boolean(body),
    motivation: motivation || base.motivation,
    motivationTailored: Boolean(motivation),
    sections,
    missing,
  };
}

/** 복사용 평문. 섹션 제목은 한국어 원문을 쓴다. */
export function tailoredText(t: Materialized): string {
  const lines: string[] = [];
  if (t.body.trim()) lines.push("[자기소개]", t.body.trim(), "");
  if (t.motivation.trim()) lines.push("[지원 동기]", t.motivation.trim(), "");
  const groups: Array<[string, Materialized["sections"]]> = [
    ["[경력]", t.sections.filter(s => s.card.kind === "career")],
    ["[프로젝트]", t.sections.filter(s => s.card.kind === "project")],
    ["[활동]", t.sections.filter(s => s.card.kind === "activity")],
    ["[기술 스택]", t.sections.filter(s => s.card.kind === "skill")],
    ["[성격·강점]", t.sections.filter(s => s.card.kind === "trait")],
  ];
  for (const [heading, group] of groups) {
    if (group.length === 0) continue;
    lines.push(heading);
    for (const section of group) {
      const card = section.card;
      if (card.kind === "career" || card.kind === "project") {
        const head = [card.title, card.subtitle].filter(Boolean).join(" · ");
        lines.push(`${head}${card.period ? ` (${card.period})` : ""}`);
        if (card.action) lines.push(`담당 업무: ${card.action}`);
        if (section.result) lines.push(`주요 성과: ${section.result}`);
      } else if (card.kind === "activity") {
        lines.push(`${[card.title, card.subtitle, card.category ? CATEGORY_LABEL[card.category][0] : ""].filter(Boolean).join(" · ")}${card.period ? ` (${card.period})` : ""}`);
        if (card.text) lines.push(card.text);
      } else if (card.kind === "skill") {
        lines.push(`${card.title}${card.level ? `(${LEVEL_LABEL[card.level][0]})` : ""}`);
      } else {
        lines.push(`- ${card.title}${card.text ? `: ${card.text}` : ""}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

/** 로컬과 서버를 합친다. 서버에 없는 공고만 붙이고 30개를 넘기지 않는다. */
export function mergeVariants(server: ResumeVariant[], local: ResumeVariant[]): ResumeVariant[] {
  const out = [...server];
  for (const variant of local) {
    if (out.length >= LIMITS.variants) break;
    if (out.some(item => item.posting === variant.posting || item.id === variant.id)) continue;
    out.push(variant);
  }
  return out;
}

// --- 자동 작성에 쓰기 ---------------------------------------------------------

/** 자동 작성이 읽는 이력서 모양(experiences.ts의 ResumeRecord와 맞음). */
export type TailorableRecord = {
  profile: { body: string; motivation: string };
  entries: Array<{ id: string; kind: string; result: string }>;
};

const TAILORED_KINDS = new Set(["career", "project"]);

/**
 * 공고별 이력서를 덮은 이력서 사본. 기본 이력서는 바꾸지 않는다.
 * - 자기소개·지원 동기: 공고별 문구가 있으면 그것을 쓴다.
 * - 경력·프로젝트: 공고별 이력서에 넣은 것만 그 순서로(공고용 성과 문구가 있으면 바꿔서). 하나도 고르지
 *   않았으면 기본 이력서 그대로. 학력 같은 다른 항목은 그대로 둔다.
 */
export function tailoredRecord<R extends TailorableRecord>(record: R, variant: ResumeVariant): R {
  const byId = new Map(record.entries.map(entry => [entry.id, entry]));
  const chosen = variant.order
    .filter(ref => ref.startsWith("entry:"))
    .map(ref => byId.get(ref.slice("entry:".length)))
    .filter((entry): entry is R["entries"][number] => Boolean(entry) && TAILORED_KINDS.has(entry!.kind))
    .map(entry => {
      const result = (variant.results[entry.id] ?? "").trim();
      return result ? { ...entry, result } : entry;
    });
  let entries = record.entries;
  if (chosen.length > 0) {
    entries = [];
    let placed = false;
    for (const entry of record.entries) {
      if (!TAILORED_KINDS.has(entry.kind)) { entries.push(entry); continue; }
      if (!placed) { entries.push(...chosen); placed = true; }
    }
  }
  return {
    ...record,
    profile: {
      ...record.profile,
      body: variant.body.trim() || record.profile.body,
      motivation: variant.motivation.trim() || record.profile.motivation,
    },
    entries,
  };
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** 지원서 제목에 회사명이 들어 있는 공고별 이력서(가장 긴 회사명 우선). 없으면 빈 값. */
export function matchVariant(variants: readonly ResumeVariant[], title: string): string {
  const haystack = squash(title);
  if (!haystack) return "";
  const hits = variants.filter(variant => squash(variant.company).length >= 2 && haystack.includes(squash(variant.company)));
  hits.sort((a, b) => squash(b.company).length - squash(a.company).length);
  return hits[0]?.id ?? "";
}

