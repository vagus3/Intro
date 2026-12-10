/**
 * 경험 보관함 항목: 타입, 한도, 검증, 기간 해석, 카드·힌트·활동 정리. 순수 모듈이다.
 * 노드 테스트가 그대로 실행하므로 React·`@/` 별칭·api.ts를 가져오지 않고, enum과 매개변수 속성도 쓰지 않는다.
 * 저장은 vault-store.ts, 서버 한도 검사는 apps/api/intro/vault/bank_schemas.py와 맞춘다.
 */
export type VaultItemKind = "skill" | "trait" | "activity";
export type SkillLevel = "" | "learning" | "used" | "confident";
export type ActivityCategory = "club" | "external" | "award" | "certificate" | "volunteer" | "education" | "other";
export type Star = { situation: string; task: string; action: string; result: string };
export type ItemLink = { id: string; url: string };
export type VaultItem = {
  id: string;
  kind: VaultItemKind;
  title: string;
  detail: string;
  level: SkillLevel;
  category: ActivityCategory | "";
  org: string;
  period: string;
  links: ItemLink[];
  star: Star | null;
  tags: string[];
  updated: string;
};
/** 이력서 원본 가운데 보관함이 읽는 부분의 구조 타입. A의 ResumeRecord와 같은 모양이다. */
export type ResumeLike = {
  profile: { body?: string; motivation?: string; name?: string };
  entries: Array<{
    id: string;
    kind: string;
    title: string;
    role: string;
    period: string;
    action: string;
    result: string;
    links: Array<{ url: string }>;
  }>;
};
export type CardKind = "career" | "project" | VaultItemKind;
export type BankCard = {
  ref: string;
  source: "resume" | "bank";
  kind: CardKind;
  id: string;
  title: string;
  subtitle: string;
  period: string;
  action: string;
  result: string;
  text: string;
  tags: string[];
  links: string[];
  level: SkillLevel;
  category: ActivityCategory | "";
  star: Star | null;
};

export const LIMITS = {
  items: 200,
  title: 120,
  detail: 2000,
  org: 120,
  period: 60,
  links: 5,
  linkChars: 2000,
  tags: 10,
  tagChars: 20,
  star: 2000,
  updated: 40,
  variants: 30,
  order: 80,
  orderChars: 80,
  body: 4000,
  motivation: 2000,
  results: 40,
  resultChars: 2000,
  tips: 40,
  tipChars: 300,
  documentBytes: 262144,
};

export const CARD_KIND_LABEL: Record<CardKind, [string, string]> = {
  career: ["경력", "Experience"],
  project: ["프로젝트", "Project"],
  skill: ["기술 스택", "Skill"],
  trait: ["성격·강점", "Strength"],
  activity: ["활동", "Activity"],
};
export const LEVEL_LABEL: Record<SkillLevel, [string, string]> = {
  "": ["수준 미선택", "No level"],
  learning: ["배우는 중", "Learning"],
  used: ["프로젝트에 써 봄", "Used in projects"],
  confident: ["자신 있음", "Confident"],
};
export const CATEGORY_LABEL: Record<ActivityCategory, [string, string]> = {
  club: ["동아리", "Club"],
  external: ["대외활동", "External activity"],
  award: ["수상", "Award"],
  certificate: ["자격증", "Certificate"],
  volunteer: ["봉사", "Volunteer"],
  education: ["교육", "Education"],
  other: ["기타", "Other"],
};

const LEVELS: SkillLevel[] = ["", "learning", "used", "confident"];
const CATEGORIES = Object.keys(CATEGORY_LABEL) as ActivityCategory[];
const KINDS: VaultItemKind[] = ["skill", "trait", "activity"];

export function safeUrl(text: string): string {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.slice(0, limit) : "";
}

function uniqueTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const raw of value) {
    const tag = text(raw, LIMITS.tagChars).trim();
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length === LIMITS.tags) break;
  }
  return out;
}

function cleanStar(value: unknown): Star | null {
  if (!value || typeof value !== "object") return null;
  const star = value as Record<string, unknown>;
  const clean = {
    situation: text(star.situation, LIMITS.star),
    task: text(star.task, LIMITS.star),
    action: text(star.action, LIMITS.star),
    result: text(star.result, LIMITS.star),
  };
  return Object.values(clean).some(part => part.trim()) ? clean : null;
}

function cleanLinks(value: unknown): ItemLink[] {
  if (!Array.isArray(value)) return [];
  const out: ItemLink[] = [];
  for (const link of value) {
    if (!link || typeof link !== "object") continue;
    const raw = link as Record<string, unknown>;
    const url = safeUrl(text(raw.url, LIMITS.linkChars));
    if (typeof raw.id === "string" && url) out.push({ id: raw.id.slice(0, 64), url });
    if (out.length === LIMITS.links) break;
  }
  return out;
}

/** 저장된 목록을 관대하게 읽는다. 잘못된 항목은 버리고, 글은 한도에서 자른다. */
export function cleanItems(list: unknown): VaultItem[] {
  if (!Array.isArray(list)) return [];
  const out: VaultItem[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const kind = entry.kind as VaultItemKind;
    const title = text(entry.title, LIMITS.title).trim();
    if (typeof entry.id !== "string" || !entry.id || !KINDS.includes(kind) || !title) continue;
    if (out.some(item => item.id === entry.id)) continue;
    out.push({
      id: entry.id.slice(0, 64),
      kind,
      title,
      detail: text(entry.detail, LIMITS.detail),
      level: LEVELS.includes(entry.level as SkillLevel) ? (entry.level as SkillLevel) : "",
      category: CATEGORIES.includes(entry.category as ActivityCategory) ? (entry.category as ActivityCategory) : "",
      org: text(entry.org, LIMITS.org),
      period: text(entry.period, LIMITS.period),
      links: cleanLinks(entry.links),
      star: cleanStar(entry.star),
      tags: uniqueTags(entry.tags),
      updated: text(entry.updated, LIMITS.updated),
    });
    if (out.length === LIMITS.items) break;
  }
  return out;
}

/** 저장소 값(JSON 문자열, {items} 모양)을 항목 목록으로 읽는다. 깨졌으면 빈 목록. */
export function readItems(raw: string | null): VaultItem[] {
  try {
    return cleanItems(JSON.parse(raw || "{}")?.items);
  } catch {
    return [];
  }
}

/** 항목이 없으면 null을 돌려 저장소 키를 지운다. */
export function serializeItems(items: VaultItem[]): string | null {
  return items.length ? JSON.stringify({ items }) : null;
}

// --- 기술 이름 정규화 -----------------------------------------------------

const ALIASES: Record<string, string> = {
  리액트: "react",
  파이썬: "python",
  자바스크립트: "javascript",
  타입스크립트: "typescript",
  자바: "java",
  스프링: "spring",
  장고: "django",
  도커: "docker",
  플러터: "flutter",
  코틀린: "kotlin",
  js: "javascript",
  ts: "typescript",
  k8s: "kubernetes",
};

/** 같은 기술을 같은 문자열로 만든다: NFKC, 소문자, 공백·기호 제거, 별칭, 끝의 js 떼기. */
export function normalizeSkill(name: string): string {
  let key = name.normalize("NFKC").toLowerCase().replace(/[\s._/-]/g, "");
  key = ALIASES[key] ?? key;
  if (key.length > 4 && key.endsWith("js")) key = key.slice(0, -2);
  return key;
}

// --- 입력 초안 → 항목 ------------------------------------------------------

export type ItemDraft = {
  title: string;
  detail: string;
  level: SkillLevel;
  category: ActivityCategory | "";
  org: string;
  period: string;
  linksText: string;
  tagsText: string;
  star: Star | null;
};

export type DraftResult =
  | { ok: true; items: VaultItem[] }
  | { ok: false; error: "title" | "duplicate" | "link" | "limit"; names?: string[] };

export function draftToItems(
  kind: VaultItemKind,
  draft: ItemDraft,
  existing: VaultItem[],
  options: { editingId?: string; makeId: () => string; now: string },
): DraftResult {
  const others = existing.filter(item => item.id !== options.editingId);
  const tags = draft.tagsText
    .split(/[,，、]/)
    .map(tag => tag.trim().slice(0, LIMITS.tagChars))
    .filter(Boolean);
  const uniqueTagList = [...new Set(tags)].slice(0, LIMITS.tags);

  const links: ItemLink[] = [];
  for (const line of draft.linksText.split("\n").map(line => line.trim()).filter(Boolean)) {
    const url = safeUrl(line);
    if (!url || url.length > LIMITS.linkChars) return { ok: false, error: "link" };
    links.push({ id: options.makeId(), url });
  }
  if (links.length > LIMITS.links) return { ok: false, error: "link" };

  const base = {
    detail: draft.detail.trim().slice(0, LIMITS.detail),
    level: kind === "skill" ? draft.level : ("" as SkillLevel),
    category: kind === "activity" ? draft.category : ("" as ActivityCategory | ""),
    org: draft.org.trim().slice(0, LIMITS.org),
    period: draft.period.trim().slice(0, LIMITS.period),
    links,
    star: kind === "activity" ? draft.star : null,
    tags: uniqueTagList,
    updated: options.now,
  };

  if (kind === "skill" && !options.editingId) {
    const names = draft.title.split(/[,，、\n]/).map(name => name.trim().slice(0, LIMITS.title)).filter(Boolean);
    if (names.length === 0) return { ok: false, error: "title" };
    const taken = new Set(others.filter(item => item.kind === "skill").map(item => normalizeSkill(item.title)));
    const duplicates = names.filter(name => taken.has(normalizeSkill(name)));
    if (duplicates.length) return { ok: false, error: "duplicate", names: duplicates };
    if (others.length + names.length > LIMITS.items) return { ok: false, error: "limit" };
    const unique = [...new Map(names.map(name => [normalizeSkill(name), name])).values()];
    return {
      ok: true,
      items: unique.map(name => ({ ...base, id: options.makeId(), kind, title: name })),
    };
  }

  const title = draft.title.trim().slice(0, LIMITS.title);
  if (!title) return { ok: false, error: "title" };
  if (kind === "skill") {
    const key = normalizeSkill(title);
    const duplicate = others.find(item => item.kind === "skill" && normalizeSkill(item.title) === key);
    if (duplicate) return { ok: false, error: "duplicate", names: [duplicate.title] };
  }
  if (!options.editingId && others.length + 1 > LIMITS.items) return { ok: false, error: "limit" };
  return {
    ok: true,
    items: [{ ...base, id: options.editingId ?? options.makeId(), kind, title }],
  };
}

// --- 기간 해석 --------------------------------------------------------------

const ONGOING = /현재|진행\s*중|재학\s*중|present|now|現在|在学中/i;

export type Period = { start: number | null; end: number | null; ongoing: boolean };

/** "2025.03 – 2025.08", "2024.09 - 현재", "2023" 같은 표기를 yyyymm 범위로 바꾼다. */
export function parsePeriod(input: string): Period {
  const ongoing = ONGOING.test(input);
  const found: Array<{ year: number; month: number | null }> = [];
  for (const match of input.matchAll(/(\d{4})\s*(?:[.\-/년]\s*(\d{1,2}))?/g)) {
    const year = Number(match[1]);
    if (year < 1980 || year > 2100) continue;
    const parsed = match[2] ? Number(match[2]) : null;
    found.push({ year, month: parsed !== null && parsed >= 1 && parsed <= 12 ? parsed : null });
    if (found.length === 2) break;
  }
  if (found.length === 0) return { start: null, end: null, ongoing };
  const yyyymm = (year: number, month: number) => year * 100 + month;
  const first = found[0];
  const start = yyyymm(first.year, first.month ?? 1);
  if (ongoing) return { start, end: null, ongoing };
  if (found.length === 1) {
    return { start, end: first.month === null ? yyyymm(first.year, 12) : start, ongoing: false };
  }
  const last = found[1];
  return { start, end: yyyymm(last.year, last.month ?? 12), ongoing: false };
}

// --- 선택 가능한 카드 ---------------------------------------------------------

function fromResume(resume: ResumeLike): BankCard[] {
  const cards: BankCard[] = [];
  for (const entry of resume.entries) {
    if (entry.kind !== "career" && entry.kind !== "project") continue;
    const links = entry.links.map(link => safeUrl(link.url)).filter(Boolean);
    const filled = [entry.title, entry.role, entry.period, entry.action, entry.result].some(part => part.trim()) || links.length > 0;
    if (!filled) continue;
    cards.push({
      ref: `entry:${entry.id}`,
      source: "resume",
      kind: entry.kind,
      id: entry.id,
      title: entry.title,
      subtitle: entry.role,
      period: entry.period,
      action: entry.action,
      result: entry.result,
      text: [entry.action, entry.result].join("\n"),
      tags: [],
      links,
      level: "",
      category: "",
      star: null,
    });
  }
  return cards;
}

function fromItem(item: VaultItem): BankCard {
  const base = {
    ref: `item:${item.id}`,
    source: "bank" as const,
    kind: item.kind,
    id: item.id,
    title: item.title,
    period: item.period,
    action: "",
    result: "",
    tags: item.tags,
    links: item.links.map(link => link.url),
    level: item.level,
    category: item.category,
    star: item.star,
  };
  if (item.kind === "skill") return { ...base, subtitle: LEVEL_LABEL[item.level][0], text: item.detail };
  if (item.kind === "trait") return { ...base, subtitle: "", text: item.detail };
  const starText = item.star
    ? [
        item.star.situation && `상황: ${item.star.situation}`,
        item.star.task && `과제: ${item.star.task}`,
        item.star.action && `행동: ${item.star.action}`,
        item.star.result && `결과: ${item.star.result}`,
      ]
        .filter(Boolean)
        .join("\n")
    : "";
  return { ...base, subtitle: item.org, text: [item.detail, starText].filter(Boolean).join("\n") };
}

/** 이력서 경력·프로젝트(내용 있는 것만)를 먼저, 그다음 보관함 항목을 저장 순서대로 놓는다. */
export function bankCards(resume: ResumeLike, items: VaultItem[]): BankCard[] {
  return [...fromResume(resume), ...items.map(fromItem)];
}

// --- 빠진 정보 힌트 ----------------------------------------------------------

export type Hint = { code: string; ko: string; en: string };

const hint = (code: string, ko: string, en: string): Hint => ({ code, ko, en });

export function completeness(card: BankCard): Hint[] {
  const hints: Hint[] = [];
  if (card.kind === "career" || card.kind === "project") {
    if (!card.period.trim()) hints.push(hint("period", "기간 없음", "No period"));
    else if (parsePeriod(card.period).start === null) hints.push(hint("period-format", "기간 형식 확인", "Check period format"));
    if (!card.subtitle.trim()) hints.push(hint("role", "역할 없음", "No role"));
    if (!card.action.trim()) hints.push(hint("action", "담당 업무 없음", "No task"));
    if (!card.result.trim()) hints.push(hint("result", "성과 없음", "No result"));
    else if (!/[0-9０-９]/.test(card.result)) hints.push(hint("numbers", "성과에 숫자 없음", "No numbers in result"));
    if (card.kind === "project" && card.links.length === 0) hints.push(hint("link", "링크 없음", "No link"));
    return hints;
  }
  if (card.kind === "activity") {
    if (!card.period.trim()) hints.push(hint("period", "기간 없음", "No period"));
    else if (parsePeriod(card.period).start === null) hints.push(hint("period-format", "기간 형식 확인", "Check period format"));
    if (!card.text.trim()) hints.push(hint("detail", "설명 없음", "No description"));
    if ((card.category === "award" || card.category === "certificate") && !card.subtitle.trim()) {
      hints.push(hint("org", "기관 없음", "No organization"));
    }
    const filled = card.star ? Object.values(card.star).filter(part => part.trim()).length : 0;
    if (filled > 0 && filled < 4) hints.push(hint("star", `STAR ${filled}/4 작성`, `STAR ${filled}/4 filled`));
    return hints;
  }
  if (card.kind === "skill") {
    if (!card.level) hints.push(hint("level", "수준 미선택", "No level"));
    if (!card.text.trim()) hints.push(hint("detail", "설명 없음", "No description"));
    return hints;
  }
  if (!card.text.trim()) hints.push(hint("example", "근거 문장 없음", "No example"));
  return hints;
}

// --- 활동 정리 ---------------------------------------------------------------

export type TimelineEntry = { card: BankCard; period: Period; hints: Hint[] };
export type TimelineGroup = { key: string; label: [string, string]; entries: TimelineEntry[] };

const KIND_ORDER: Array<{ key: string; kind?: CardKind; category?: ActivityCategory }> = [
  { key: "career", kind: "career" },
  { key: "project", kind: "project" },
  { key: "club", category: "club" },
  { key: "external", category: "external" },
  { key: "award", category: "award" },
  { key: "certificate", category: "certificate" },
  { key: "volunteer", category: "volunteer" },
  { key: "education", category: "education" },
  { key: "other", category: "other" },
];

function byRecency(a: TimelineEntry, b: TimelineEntry): number {
  const endA = a.period.end ?? 0;
  const endB = b.period.end ?? 0;
  if (endA !== endB) return endB - endA;
  return (b.period.start ?? 0) - (a.period.start ?? 0);
}

/** 연도별(진행 중 → 끝난 연도 내림차순 → 기간 없음)과 종류별로 묶는다. Date를 쓰지 않는다. */
export function timeline(cards: BankCard[]): { byYear: TimelineGroup[]; byKind: TimelineGroup[] } {
  const entries: TimelineEntry[] = cards
    .filter(card => card.kind === "career" || card.kind === "project" || card.kind === "activity")
    .map(card => ({ card, period: parsePeriod(card.period), hints: completeness(card) }));

  const years = new Map<string, TimelineEntry[]>();
  const add = (key: string, entry: TimelineEntry) => years.set(key, [...(years.get(key) ?? []), entry]);
  for (const entry of entries) {
    if (entry.period.start === null) add("undated", entry);
    else if (entry.period.ongoing) add("ongoing", entry);
    else add(String(Math.floor((entry.period.end ?? 0) / 100)), entry);
  }
  const yearKeys = [...years.keys()]
    .filter(key => key !== "ongoing" && key !== "undated")
    .sort((a, b) => Number(b) - Number(a));
  const yearOrder = [...(years.has("ongoing") ? ["ongoing"] : []), ...yearKeys, ...(years.has("undated") ? ["undated"] : [])];
  const byYear: TimelineGroup[] = yearOrder.map(key => ({
    key,
    label:
      key === "ongoing" ? ["진행 중", "Ongoing"]
      : key === "undated" ? ["기간 미입력", "No dates"]
      : [`${key}년`, key],
    entries: [...(years.get(key) ?? [])].sort(byRecency),
  }));

  const byKind: TimelineGroup[] = [];
  for (const group of KIND_ORDER) {
    const members = entries.filter(entry =>
      group.kind
        ? entry.card.kind === group.kind
        : entry.card.kind === "activity" && (entry.card.category || "other") === group.category,
    );
    if (members.length === 0) continue;
    byKind.push({ key: group.key, label: kindGroupLabel(group.key), entries: [...members].sort(byRecency) });
  }
  return { byYear, byKind };
}

function kindGroupLabel(key: string): [string, string] {
  const map: Record<string, [string, string]> = {
    career: CARD_KIND_LABEL.career,
    project: CARD_KIND_LABEL.project,
    club: CATEGORY_LABEL.club,
    external: CATEGORY_LABEL.external,
    award: CATEGORY_LABEL.award,
    certificate: CATEGORY_LABEL.certificate,
    volunteer: CATEGORY_LABEL.volunteer,
    education: CATEGORY_LABEL.education,
    other: CATEGORY_LABEL.other,
  };
  return map[key];
}

// --- 서버 문서와 합치기 ---------------------------------------------------------

/** 서버에 없는 항목만 붙인다. 같은 기술 이름이 서버에 있으면 로컬 쪽은 붙이지 않는다. */
export function mergeItems(server: VaultItem[], local: VaultItem[]): { items: VaultItem[]; added: number } {
  const ids = new Set(server.map(item => item.id));
  const skills = new Set(server.filter(item => item.kind === "skill").map(item => normalizeSkill(item.title)));
  const items = [...server];
  let added = 0;
  for (const item of local) {
    if (items.length >= LIMITS.items) break;
    if (ids.has(item.id)) continue;
    if (item.kind === "skill" && skills.has(normalizeSkill(item.title))) continue;
    items.push(item);
    ids.add(item.id);
    if (item.kind === "skill") skills.add(normalizeSkill(item.title));
    added++;
  }
  return { items, added };
}
