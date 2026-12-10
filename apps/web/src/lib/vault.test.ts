// 실행: npm test  (상대 경로 ./x.ts로만 가져온다. 목데이터 대신 인라인 fixture를 쓴다)
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Posting } from "./mock-data.ts";
import {
  applyRecommendation,
  createVariant,
  matchVariant,
  tailoredRecord,
  defaultOrder,
  mergeVariants,
  moveRef,
  materialize,
  pruneRefs,
  tailoredText,
  type ResumeVariant,
} from "./resume-variants.ts";
import {
  bankCards,
  cleanItems,
  completeness,
  draftToItems,
  mergeItems,
  normalizeSkill,
  parsePeriod,
  readItems,
  safeUrl,
  serializeItems,
  timeline,
  type BankCard,
  type ItemDraft,
  type ResumeLike,
  type VaultItem,
} from "./vault-items.ts";
import { matchPosting, parseRecommendation, postingTarget, recommendRequest } from "./vault-match.ts";

const now = "2026-12-06T00:00:00.000Z";
const resume: ResumeLike = {
  profile: { body: "기본 자기소개", motivation: "기본 동기" },
  entries: [
    { id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "2025.03 – 2025.08", action: "가상 스크롤을 TypeScript로 적용", result: "렌더링 40% 단축", links: [] },
    { id: "project-main", kind: "project", title: "", role: "", period: "", action: "", result: "", links: [] },
    { id: "project-2", kind: "project", title: "배차 대시보드", role: "", period: "2024", action: "", result: "", links: [{ url: "https://example.com/demo" }] },
  ],
};

function item(overrides: Partial<VaultItem> & { id: string; kind: VaultItem["kind"] }): VaultItem {
  return {
    title: "항목",
    detail: "",
    level: "",
    category: "",
    org: "",
    period: "",
    links: [],
    star: null,
    tags: [],
    updated: now,
    ...overrides,
  };
}

const react = item({ id: "r1", kind: "skill", title: "React", level: "confident", detail: "배차 대시보드에 사용" });
const teamwork = item({ id: "t1", kind: "trait", title: "끈기", detail: "끝까지 파고들었어요", tags: ["협업"] });
const hackathon = item({
  id: "a1",
  kind: "activity",
  title: "교내 해커톤",
  category: "award",
  period: "2025.05",
  org: "한빛대학교",
  star: { situation: "팀 프로젝트", task: "", action: "", result: "우수상" },
});

const draft = (overrides: Partial<ItemDraft> = {}): ItemDraft => ({
  title: "",
  detail: "",
  level: "",
  category: "",
  org: "",
  period: "",
  linksText: "",
  tagsText: "",
  star: null,
  ...overrides,
});
let counter = 0;
const makeId = () => `id${++counter}`;

test("parseItems: 잘못된 항목을 버리고 허용 밖 값을 바꾼다", () => {
  const cleaned = cleanItems([
    { id: "a", kind: "hobby", title: "x" },
    { id: "b", kind: "skill", title: "   " },
    { id: "c", kind: "skill", title: "React", level: "expert", category: "party", links: [{ id: "l", url: "javascript:alert(1)" }] },
    { id: "c", kind: "skill", title: "중복" },
    null,
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].level, "");
  assert.equal(cleaned[0].category, "");
  assert.deepEqual(cleaned[0].links, []);
});

test("parseItems: 200개까지만 받고 글은 한도에서 자른다", () => {
  const many = Array.from({ length: 201 }, (_, i) => ({ id: `i${i}`, kind: "trait", title: `강점${i}` }));
  assert.equal(cleanItems(many).length, 200);
  assert.equal(cleanItems([{ id: "x", kind: "trait", title: "가".repeat(500) }])[0].title.length, 120);
  assert.deepEqual(readItems("깨진 json"), []);
  assert.deepEqual(readItems(null), []);
  assert.equal(serializeItems([]), null);
});

test("safeUrl은 http와 https만 받는다", () => {
  assert.equal(safeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(safeUrl("ftp://example.com"), "");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("not a url"), "");
});

test("normalizeSkill은 같은 기술을 같은 문자열로 만든다", () => {
  assert.equal(normalizeSkill("React.js"), normalizeSkill("리액트"));
  assert.equal(normalizeSkill("reactjs"), normalizeSkill("React"));
  assert.equal(normalizeSkill("Next.js"), "next");
  assert.equal(normalizeSkill("TS"), normalizeSkill("TypeScript"));
  assert.equal(normalizeSkill("Node.js"), "node");
});

test("draftToItems: 쉼표로 기술을 여러 개 만든다", () => {
  const result = draftToItems("skill", draft({ title: "React, TypeScript", level: "used" }), [], { makeId, now });
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.items.map(i => i.title), ["React", "TypeScript"]);
});

test("draftToItems: 같은 기술이 있으면 duplicate", () => {
  const result = draftToItems("skill", draft({ title: "리액트" }), [react], { makeId, now });
  assert.deepEqual(result, { ok: false, error: "duplicate", names: ["리액트"] });
});

test("draftToItems: 수정 중인 항목은 중복 비교에서 뺀다", () => {
  const result = draftToItems("skill", draft({ title: "React", level: "used" }), [react], { editingId: "r1", makeId, now });
  assert.equal(result.ok, true);
});

test("draftToItems: 잘못된 링크와 한도", () => {
  const bad = draftToItems("activity", draft({ title: "봉사", linksText: "ftp://example.com" }), [], { makeId, now });
  assert.deepEqual(bad, { ok: false, error: "link" });
  const full = Array.from({ length: 200 }, (_, i) => item({ id: `x${i}`, kind: "trait", title: `강점${i}` }));
  const over = draftToItems("trait", draft({ title: "새 강점", detail: "근거" }), full, { makeId, now });
  assert.deepEqual(over, { ok: false, error: "limit" });
});

test("parsePeriod: 표기별 범위", () => {
  assert.deepEqual(parsePeriod("2025.03 – 2025.08"), { start: 202503, end: 202508, ongoing: false });
  assert.deepEqual(parsePeriod("2025.05"), { start: 202505, end: 202505, ongoing: false });
  assert.deepEqual(parsePeriod("2024.09 - 현재"), { start: 202409, end: null, ongoing: true });
  assert.deepEqual(parsePeriod("2025년 3월 ~ 2025년 8월"), { start: 202503, end: 202508, ongoing: false });
  assert.deepEqual(parsePeriod("2023"), { start: 202301, end: 202312, ongoing: false });
  assert.equal(parsePeriod("").start, null);
  assert.equal(parsePeriod("작년 여름").start, null);
});

test("bankCards: 빈 이력서 항목은 건너뛰고 이력서가 먼저 온다", () => {
  const cards = bankCards(resume, [react]);
  assert.deepEqual(cards.map(c => c.ref), ["entry:career-main", "entry:project-2", "item:r1"]);
  assert.equal(cards[0].source, "resume");
  assert.equal(cards[2].source, "bank");
});

test("completeness: 빠진 정보를 종류별로 알려 준다", () => {
  const cards = bankCards(resume, [react, teamwork, hackathon, item({ id: "go", kind: "skill", title: "Go" })]);
  const codes = (ref: string) => completeness(cards.find(c => c.ref === ref)!).map(h => h.code);
  assert.ok(codes("entry:project-2").includes("result"));
  assert.ok(!codes("entry:project-2").includes("link"));
  assert.ok(!codes("entry:career-main").includes("numbers"));
  assert.ok(codes("item:a1").includes("star"));
  assert.ok(!codes("item:a1").includes("org"));
  assert.ok(!codes("item:r1").includes("level"));
  assert.ok(codes("item:go").includes("level"));
  assert.ok(!codes("item:t1").includes("example"));
});

test("timeline: 진행 중이 먼저, 기간 미입력이 마지막", () => {
  const extra = item({ id: "ongoing", kind: "activity", title: "스터디", period: "2024.09 - 현재", category: "club" });
  const undated = item({ id: "nodate", kind: "activity", title: "봉사 메모", category: "volunteer" });
  const t = timeline(bankCards(resume, [hackathon, extra, undated]));
  assert.deepEqual(t.byYear.map(g => g.key), ["ongoing", "2025", "2024", "undated"]);
  assert.deepEqual(t.byKind.map(g => g.key), ["career", "project", "club", "award", "volunteer"]);
});

test("matchPosting: 기술은 항목과 이력서 글로 맞고, 인재상은 태그로 맞는다", () => {
  const target = postingTarget({
    id: "hanbit-frontend",
    company: "한빛테크",
    role: "프론트엔드",
    talent: ["협업을 중시하는 사람"],
    stack: { required: ["React", "TypeScript", "Docker"], preferred: [] },
    questions: [],
    keywords: [],
    dday: 1,
    deadline: "",
    status: "draft",
    source: "saramin",
  } as unknown as Posting);
  const cards = bankCards(resume, [react, item({ id: "t2", kind: "trait", title: "협업", detail: "팀과 기준을 맞췄어요", tags: ["협업"] })]);
  const result = matchPosting(target, cards);
  assert.equal(result.required[0].matched, true);
  assert.deepEqual(result.required[0].via, ["item:r1"]);
  assert.equal(result.required[1].matched, true);
  assert.ok(result.required[1].via.includes("entry:career-main"));
  assert.equal(result.required[2].matched, false);
  assert.equal(result.talent[0].matched, true);
  assert.deepEqual(result.extraSkills, []);
});

test("recommendRequest: 링크를 보내지 않고 20개면 글을 600자 이하로 자른다", () => {
  const target = postingTarget({
    id: "hanbit-frontend", company: "한빛테크", role: "프론트엔드", talent: [],
    stack: { required: ["React"], preferred: [] }, keywords: [], dday: 1, deadline: "", status: "draft", source: "saramin",
    questions: [{ id: "q1", prompt: "지원 동기를 적어 주세요.", short: "동기", limit: { max: 700, basis: "with_spaces" }, rule: {}, body: "", cited: [] }],
  } as unknown as Posting);
  const many = Array.from({ length: 20 }, (_, i) => item({ id: `s${i}`, kind: "skill", title: `기술${i}`, detail: "가".repeat(2000), links: [{ id: "l", url: "https://example.com" }] }));
  const cards: BankCard[] = bankCards({ profile: {}, entries: [] }, many);
  const body = recommendRequest(target, cards, "김지원");
  assert.equal(body.items.length, 20);
  assert.ok(body.items.every(i => i.text.length <= 600));
  assert.ok(!JSON.stringify(body).includes("example.com"));
  assert.equal(body.posting.questions.length, 1);
  assert.throws(() => recommendRequest(target, [...cards, ...cards.slice(0, 1)], "김지원"), RangeError);
});

test("parseRecommendation: 모르는 id와 틀린 relevance를 버린다", () => {
  const out = parseRecommendation(
    {
      fit_summary: "요약",
      per_item: [
        { id: "item:r1", relevance: "high", how_to_use: "문항 1에서 쓰세요.", target_question: 0 },
        { id: "item:zzz", relevance: "high", how_to_use: "x", target_question: 0 },
        { id: "item:r1", relevance: "low", how_to_use: "중복", target_question: null },
        { id: "item:r1", relevance: "maybe", how_to_use: "틀림", target_question: null },
      ],
      gaps: ["빈 칸", 3],
      suggested_order: ["item:zzz", "item:r1"],
    },
    new Set(["item:r1"]),
  );
  assert.deepEqual(out.per_item.map(p => p.id), ["item:r1"]);
  assert.deepEqual(out.suggested_order, ["item:r1"]);
  assert.deepEqual(out.gaps, ["빈 칸"]);
});

test("defaultOrder: 강점은 기본으로 넣지 않는다", () => {
  const cards = bankCards(resume, [react, teamwork, hackathon]);
  const order = defaultOrder(cards);
  assert.ok(!order.includes("item:t1"));
  assert.equal(order[0], "entry:career-main");
});

test("moveRef와 경계", () => {
  assert.deepEqual(moveRef(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveRef(["a", "b"], "a", -1), ["a", "b"]);
  assert.deepEqual(moveRef(["a", "b"], "b", 1), ["a", "b"]);
  assert.deepEqual(moveRef(["a"], "zzz", 1), ["a"]);
});

test("applyRecommendation: 추천이 앞, 나머지 유지, 모르는 ref 무시, tips 저장", () => {
  const cards = bankCards(resume, [react, hackathon]);
  const base = createVariant({ id: "hanbit-frontend", company: "한빛테크", role: "프론트엔드" }, cards, now, "v1");
  const next = applyRecommendation(
    base,
    { suggested_order: ["item:a1", "item:ghost", "item:r1"], per_item: [{ id: "item:a1", how_to_use: "해커톤 우수상을 앞세우세요." }] },
    new Set(cards.map(c => c.ref)),
    now,
  );
  assert.equal(next.order[0], "item:a1");
  assert.equal(next.order[1], "item:r1");
  assert.ok(!next.order.includes("item:ghost"));
  assert.equal(next.tips["item:a1"], "해커톤 우수상을 앞세우세요.");
});

test("materialize: 덮어쓴 문구와 기본 문구, 빠진 항목", () => {
  const cards = bankCards(resume, [react]);
  const variant: ResumeVariant = {
    ...createVariant({ id: "p", company: "한빛", role: "" }, cards, now, "v"),
    order: ["entry:career-main", "item:gone", "item:r1"],
    body: "  ",
    motivation: "이 공고용 동기",
    results: { "career-main": "공고용 성과" },
  };
  const t = materialize(variant, cards, { body: "기본 자기소개", motivation: "기본 동기" });
  assert.equal(t.body, "기본 자기소개");
  assert.equal(t.bodyTailored, false);
  assert.equal(t.motivation, "이 공고용 동기");
  assert.equal(t.sections[0].result, "공고용 성과");
  assert.equal(t.sections[0].resultTailored, true);
  assert.deepEqual(t.missing, ["item:gone"]);
  assert.match(tailoredText(t), /\[지원 동기\]\n이 공고용 동기/);
  assert.match(tailoredText(t), /주요 성과: 공고용 성과/);
});

test("pruneRefs는 빠진 항목의 순서·메모·성과를 지운다", () => {
  const variant: ResumeVariant = {
    id: "v", posting: "p", company: "", role: "", order: ["entry:career-main", "item:gone"], body: "", motivation: "",
    results: { "career-main": "a", gone: "b" }, tips: { "item:gone": "c" }, created: now, updated: now,
  };
  const pruned = pruneRefs(variant, new Set(["entry:career-main"]));
  assert.deepEqual(pruned.order, ["entry:career-main"]);
  assert.deepEqual(pruned.results, { "career-main": "a" });
  assert.deepEqual(pruned.tips, {});
});

test("mergeItems와 mergeVariants: 서버 값을 우선하고 같은 기술은 한 번만", () => {
  const merged = mergeItems([react], [item({ id: "r2", kind: "skill", title: "리액트" }), teamwork]);
  assert.equal(merged.added, 1);
  assert.deepEqual(merged.items.map(i => i.id), ["r1", "t1"]);
  const variants = mergeVariants(
    [createVariant({ id: "a", company: "", role: "" }, [], now, "v1")],
    [createVariant({ id: "a", company: "", role: "" }, [], now, "v2"), createVariant({ id: "b", company: "", role: "" }, [], now, "v3")],
  );
  assert.equal(variants.length, 2);
});

// --- 공고별 이력서로 자동 작성 -------------------------------------------------

const baseRecord = {
  profile: { name: "김지원", body: "기본 자기소개", motivation: "기본 지원 동기" },
  entries: [
    { id: "edu", kind: "education", title: "한빛대학교", role: "", period: "", action: "", result: "", links: [] },
    { id: "c1", kind: "career", title: "물류 인턴", role: "", period: "", action: "배차 화면", result: "1.6초", links: [] },
    { id: "p1", kind: "project", title: "무장애 지도", role: "", period: "", action: "키보드 접근", result: "수상", links: [] },
    { id: "c2", kind: "career", title: "카페 매니저", role: "", period: "", action: "재고", result: "", links: [] },
  ],
};

test("tailoredRecord: 공고별 순서·성과·문구를 덮고 기본 이력서는 그대로", () => {
  const variant = {
    ...createVariant({ id: "hanbit", company: "한빛테크", role: "프론트엔드" }, [], "2026-12-09T00:00:00Z", "v1"),
    order: ["item:skill-1", "entry:p1", "entry:c1"],
    body: "한빛테크용 자기소개",
    motivation: " ",
    results: { c1: "첫 화면 4.2초 → 1.6초(한빛테크 관제 화면과 같은 문제)" },
  };
  const out = tailoredRecord(baseRecord, variant);
  assert.equal(out.profile.body, "한빛테크용 자기소개");
  assert.equal(out.profile.motivation, "기본 지원 동기"); // 비어 있으면 기본 문구
  assert.deepEqual(out.entries.map(e => e.id), ["edu", "p1", "c1"]); // 고른 경력·프로젝트만 그 순서로, 학력은 그대로
  assert.equal(out.entries[2].result, "첫 화면 4.2초 → 1.6초(한빛테크 관제 화면과 같은 문제)");
  assert.equal(out.profile.name, "김지원");
  assert.equal(baseRecord.entries.length, 4); // 원본은 바뀌지 않음
  assert.equal(baseRecord.profile.body, "기본 자기소개");
});

test("tailoredRecord: 경력·프로젝트를 하나도 고르지 않았으면 기본 이력서의 경력을 쓴다", () => {
  const variant = { ...createVariant({ id: "x", company: "누리", role: "" }, [], "2026-12-09T00:00:00Z", "v2"), order: ["item:a"] };
  assert.deepEqual(tailoredRecord(baseRecord, variant).entries.map(e => e.id), ["edu", "c1", "p1", "c2"]);
});

test("matchVariant: 지원서 제목에 회사명이 있으면 그 공고별 이력서, 긴 이름 우선", () => {
  const make = (id: string, company: string) => createVariant({ id, company, role: "" }, [], "2026-12-09T00:00:00Z", id);
  const variants = [make("a", "한빛"), make("b", "한빛테크"), make("c", "누리 소프트")];
  assert.equal(matchVariant(variants, "[한빛테크] 2027 신입 프론트엔드 지원서"), variants[1].id);
  assert.equal(matchVariant(variants, "누리소프트 백엔드"), variants[2].id);
  assert.equal(matchVariant(variants, "다른 회사"), "");
  assert.equal(matchVariant(variants, ""), "");
});
