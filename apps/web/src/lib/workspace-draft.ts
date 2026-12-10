/**
 * 작업실 AI 초안 요청(/api/v1/ai/draft)을 만든다. 서버는 받은 글로만 초안을 쓰고 저장하지 않는다.
 * 경험은 내 이력서의 경력·프로젝트와 경험 보관함 카드에서 내용이 있는 것을 최대 6개 고른다.
 */
import type { BankCard } from "./vault-items.ts";

export const MAX_DRAFT_ITEMS = 6;
const FIELD = 1500;
const TITLE = 120;

export type DraftItem = { id: string; title: string; situation: string; task: string; action: string; result: string };

export type DraftRequest = {
  /** site: 채용 사이트 id. 서버가 그 사이트의 양식 기준을 프롬프트에 함께 넣는다(모르는 값은 무시). */
  posting: { company: string; role: string; site?: string };
  question: { prompt: string; limit_max: number | null; limit_basis: string; rule: { unit?: string; newline?: string; encoding?: string } };
  items: DraftItem[];
  tone?: string;
  name?: string;
};

const clip = (value: string, max: number) => value.trim().slice(0, max);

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
  };
  return item.situation || item.task || item.action || item.result ? item : null;
}

/** 이력서 경력·프로젝트를 먼저, 그다음 보관함 활동·경력 카드. 기술·성격 카드는 근거 글이 짧아 뺀다. */
export function pickDraftItems(cards: readonly BankCard[], limit = MAX_DRAFT_ITEMS): DraftItem[] {
  const rank = (card: BankCard) => (card.source === "resume" ? 0 : card.kind === "activity" || card.kind === "career" || card.kind === "project" ? 1 : 2);
  const usable = cards
    .filter(card => rank(card) < 2)
    .map(card => ({ card, item: draftItem(card) }))
    .filter((entry): entry is { card: BankCard; item: DraftItem } => entry.item !== null)
    .sort((a, b) => rank(a.card) - rank(b.card));
  return usable.slice(0, limit).map(entry => entry.item);
}
