import assert from "node:assert/strict";
import { test } from "node:test";

import type { BankCard } from "./vault-items.ts";
import { buildDraftRequest, draftCandidates, draftItem, evidenceFrom, MAX_DRAFT_CANDIDATES, postingSignals } from "./workspace-draft.ts";

function card(overrides: Partial<BankCard>): BankCard {
  return {
    ref: "item:x", source: "bank", kind: "activity", id: "x", title: "활동", subtitle: "", period: "",
    action: "", result: "", text: "", tags: [], links: [], level: "", category: "", star: null,
    ...overrides,
  } as BankCard;
}

test("draftItem: 보관함 STAR는 그대로, 이력서 경력은 담당 업무·성과를 행동·결과로, 태그는 검색용으로", () => {
  const bank = draftItem(card({ ref: "item:a", star: { situation: "상황", task: "", action: "행동", result: "결과" }, tags: ["협업", " 협업 ", "갈등"] }));
  assert.deepEqual(bank, { id: "item:a", title: "활동", situation: "상황", task: "", action: "행동", result: "결과", tags: ["협업", "갈등"] });
  const resume = draftItem(card({ ref: "entry:b", source: "resume", kind: "career", title: "", subtitle: "인턴", action: "대시보드", result: "4.2초 → 1.6초" }));
  assert.equal(resume?.title, "인턴");
  assert.equal(resume?.action, "대시보드");
  assert.equal(draftItem(card({ ref: "item:empty" })), null, "내용이 없으면 보내지 않는다");
});

test("draftCandidates: 이력서 먼저, 기술·성격 카드는 빼고, 최대 30개", () => {
  const cards = [
    card({ ref: "item:skill", kind: "skill", text: "React" }),
    card({ ref: "item:act", text: "동아리" }),
    card({ ref: "entry:job", source: "resume", kind: "career", action: "개발" }),
    ...Array.from({ length: 40 }, (_, n) => card({ ref: `item:${n}`, text: `활동 ${n}` })),
  ];
  const got = draftCandidates(cards);
  assert.equal(got.length, MAX_DRAFT_CANDIDATES);
  assert.equal(got[0].id, "entry:job");
  assert.equal(got[1].id, "item:act");
  assert.ok(!got.some(item => item.id === "item:skill"));
});

test("postingSignals: 인재상·기술을 서버 제한(12개, 80자)에 맞춰 보낸다", () => {
  const long = "가".repeat(100);
  const got = postingSignals({ talent: [" 협업하는 사람 ", "", long, ...Array.from({ length: 20 }, (_, n) => `인재상 ${n}`)], stack: { required: ["React"], preferred: [] } });
  assert.equal(got.talent.length, 12);
  assert.equal(got.talent[0], "협업하는 사람");
  assert.equal(got.talent[1].length, 80);
  assert.deepEqual(got.required, ["React"]);
  assert.deepEqual(postingSignals({}), { talent: [], required: [], preferred: [] });
});

test("buildDraftRequest: 공고 신호를 넣고, 후보에 없는 avoid id는 뺀다", () => {
  const items = [draftItem(card({ ref: "item:a", text: "활동" }))!, draftItem(card({ ref: "item:b", text: "활동" }))!];
  const request = buildDraftRequest(
    { company: "한빛테크", role: "프론트엔드", source: "wanted", talent: ["협업"], stack: { required: ["React"], preferred: ["Next.js"] } },
    { prompt: "지원 동기", limit: { max: 500, basis: "with_spaces" }, rule: { unit: "grapheme", newline: "lf", encoding: "utf8" } },
    items,
    { avoid: ["item:b", "item:gone", "item:b"], name: "" },
  );
  assert.deepEqual(request.posting, { company: "한빛테크", role: "프론트엔드", site: "wanted", talent: ["협업"], required: ["React"], preferred: ["Next.js"] });
  assert.deepEqual(request.avoid_item_ids, ["item:b"]);
  assert.equal(request.name, undefined);
  assert.equal(request.question.limit_max, 500);
});

test("evidenceFrom: 인용한 경험 먼저, 그다음 골랐지만 인용하지 않은 경험", () => {
  const items = ["a", "b", "c"].map(id => ({ ...draftItem(card({ ref: id, title: `경험 ${id}`, text: "활동" }))! }));
  const got = evidenceFrom(
    { text: "", cited_item_ids: ["c"], used_item_ids: ["a", "c", "zzz"], evidence: [{ id: "a", reasons: ["React"] }, { id: "c", reasons: [] }] },
    items,
  );
  assert.deepEqual(got.map(row => [row.id, row.cited, row.reasons]), [["c", true, []], ["a", false, ["React"]]]);
  assert.equal(got[0].title, "경험 c");
  assert.deepEqual(evidenceFrom({ text: "", cited_item_ids: ["b"] }, items).map(row => row.id), ["b"], "예전 서버(used 없음)도 읽는다");
});
