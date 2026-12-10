/**
 * 작업실 AI 초안 요청(/api/v1/ai/draft)을 만든다. 서버는 받은 글로만 초안을 쓰고 저장하지 않는다.
 *
 * - 경험 후보: 내 이력서의 경력·프로젝트와 경험 보관함 카드 가운데 내용이 있는 것을 최대 30개 보낸다.
 *   서버가 문항·인재상·기술에 맞는 경험을 6개까지 골라(검색) 그것만 AI에 보낸다.
 * - 공고 신호: 인재상·필수/우대 기술을 함께 보내 회사마다 다른 답을 쓰게 한다.
 * - 다른 문항에서 이미 쓴 경험은 avoid로 보내 문항마다 다른 이야기를 쓰게 한다.
 */
import type { Posting, Question } from "./mock-data.ts";
import type { BankCard } from "./vault-items.ts";

export const MAX_DRAFT_CANDIDATES = 30;
/** 서버의 목록 제한(인재상·기술 각 12개, 한 줄 80자)과 경험 태그 제한(10개, 30자). */
const LIST_ITEMS = 12;
const LIST_CHARS = 80;
const TAG_ITEMS = 10;
const TAG_CHARS = 30;
const FIELD = 1500;
const TITLE = 120;

export type DraftItem = {
  id: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  /** 검색에만 쓰고 AI에는 보내지 않는다. */
  tags: string[];
};

export type PostingSignals = { talent: string[]; required: string[]; preferred: string[] };

export type DraftRequest = {
  /** site: 채용 사이트 id. 서버가 그 사이트의 양식 기준을 프롬프트에 함께 넣는다(모르는 값은 무시). */
  posting: { company: string; role: string; site?: string } & PostingSignals;
  question: { prompt: string; limit_max: number | null; limit_basis: string; rule: { unit?: string; newline?: string; encoding?: string } };
  items: DraftItem[];
  avoid_item_ids: string[];
  tone?: string;
  name?: string;
};

/** done 이벤트(서버 AiDraftDone). */
export type DraftDone = {
  text: string;
  cited_item_ids: string[];
  used_item_ids?: string[];
  evidence?: { id: string; reasons: string[] }[];
  retrieval?: "hybrid" | "keyword" | "order";
};

/** 화면에 보여 줄 근거: 경험 제목과 고른 이유(공고·문항 낱말). */
export type Evidence = { id: string; title: string; reasons: string[]; cited: boolean };

const clip = (value: string, max: number) => value.trim().slice(0, max);

function clipList(values: readonly string[] | undefined, items: number, chars: number): string[] {
  const out: string[] = [];
  for (const value of values ?? []) {
    const text = clip(value, chars);
    if (text && !out.includes(text)) out.push(text);
    if (out.length === items) break;
  }
  return out;
}

/** 카드 하나를 요청 항목으로. 보관함 STAR가 있으면 그대로, 이력서 경력은 담당 업무·주요 성과를 행동·결과로. */
export function draftItem(card: BankCard): DraftItem | null {
  const star = card.star;
  const item: DraftItem = {
    id: card.ref,
    title: clip(card.title || card.subtitle, TITLE),
    situation: clip(star?.situation ?? "", FIELD),
    task: clip(star?.task ?? "", FIELD),
    action: clip(star?.action || card.action || (card.source === "bank" ? card.text : ""), FIELD),
    result: clip(star?.result || card.result, FIELD),
    tags: clipList(card.tags, TAG_ITEMS, TAG_CHARS),
  };
  return item.situation || item.task || item.action || item.result ? item : null;
}

/** 경험 후보: 이력서 경력·프로젝트를 먼저, 그다음 보관함 활동·경력 카드. 기술·성격 카드는 근거 글이 짧아 뺀다. */
export function draftCandidates(cards: readonly BankCard[], limit = MAX_DRAFT_CANDIDATES): DraftItem[] {
  const rank = (card: BankCard) => (card.source === "resume" ? 0 : card.kind === "activity" || card.kind === "career" || card.kind === "project" ? 1 : 2);
  return cards
    .filter(card => rank(card) < 2)
    .map(card => ({ card, item: draftItem(card) }))
    .filter((entry): entry is { card: BankCard; item: DraftItem } => entry.item !== null)
    .sort((a, b) => rank(a.card) - rank(b.card))
    .slice(0, limit)
    .map(entry => entry.item);
}

/** 공고의 인재상·필수/우대 기술(공고 가져오기에서 읽은 값). */
export function postingSignals(posting: Pick<Posting, "talent" | "stack">): PostingSignals {
  return {
    talent: clipList(posting.talent, LIST_ITEMS, LIST_CHARS),
    required: clipList(posting.stack?.required, LIST_ITEMS, LIST_CHARS),
    preferred: clipList(posting.stack?.preferred, LIST_ITEMS, LIST_CHARS),
  };
}

export function buildDraftRequest(
  posting: Pick<Posting, "company" | "role" | "source" | "talent" | "stack">,
  question: Pick<Question, "prompt" | "limit" | "rule">,
  items: readonly DraftItem[],
  options: { avoid?: Iterable<string>; name?: string } = {},
): DraftRequest {
  const ids = new Set(items.map(item => item.id));
  return {
    posting: { company: posting.company, role: posting.role, site: posting.source, ...postingSignals(posting) },
    question: { prompt: question.prompt, limit_max: question.limit.max, limit_basis: question.limit.basis, rule: question.rule },
    items: [...items],
    // 후보에 없는 id는 보내지 않는다(서버 목록 제한도 후보 수와 같다)
    avoid_item_ids: [...new Set(options.avoid ?? [])].filter(id => ids.has(id)).slice(0, MAX_DRAFT_CANDIDATES),
    name: options.name || undefined,
  };
}

/** 근거 목록: AI가 실제로 인용한 경험을 먼저, 그다음 서버가 골랐지만 인용하지 않은 경험. */
export function evidenceFrom(done: DraftDone, items: readonly DraftItem[]): Evidence[] {
  const titles = new Map(items.map(item => [item.id, item.title]));
  const reasons = new Map((done.evidence ?? []).map(row => [row.id, row.reasons]));
  const cited = done.cited_item_ids.filter(id => titles.has(id));
  const used = (done.used_item_ids ?? []).filter(id => titles.has(id) && !cited.includes(id));
  return [...cited, ...used].map(id => ({ id, title: titles.get(id) ?? id, reasons: reasons.get(id) ?? [], cited: cited.includes(id) }));
}
