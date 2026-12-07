import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_POSTINGS, demoCards } from "./landing-demo.ts";
import { postingTarget, matchPosting } from "./vault-match.ts";

const cards = demoCards();
const hanbit = DEMO_POSTINGS.find(posting => posting.id === "hanbit-frontend")!;
const nuri = DEMO_POSTINGS.find(posting => posting.id === "nuri-backend")!;

function refs(...list: string[]) {
  return cards.filter(card => list.includes(card.ref));
}

function counts(result: ReturnType<typeof matchPosting>) {
  const count = (rows: { matched: boolean }[]) => `${rows.filter(row => row.matched).length}/${rows.length}`;
  return [count(result.required), count(result.preferred), count(result.talent)];
}

describe("랜딩 보관함 체험", () => {
  it("가상 카드 여섯 개가 정해진 순서로 나온다", () => {
    assert.deepEqual(cards.map(card => card.ref), [
      "entry:career-main", "item:react", "item:typescript", "item:python", "item:hackathon", "item:teamwork",
    ]);
  });

  it("체험 카드에는 링크가 없다", () => {
    assert.ok(cards.every(card => card.links.length === 0));
  });

  it("한빛테크: 기본, 해커톤, 협업을 더할 때 맞는 항목 수가 정해진 대로 바뀐다", () => {
    const target = postingTarget(hanbit);
    assert.deepEqual(counts(matchPosting(target, refs("entry:career-main", "item:react", "item:typescript"))), ["2/2", "0/3", "0/3"]);
    assert.deepEqual(counts(matchPosting(target, refs("entry:career-main", "item:react", "item:typescript", "item:hackathon"))), ["2/2", "1/3", "2/3"]);
    assert.deepEqual(counts(matchPosting(target, refs("entry:career-main", "item:react", "item:typescript", "item:hackathon", "item:teamwork"))), ["2/2", "1/3", "3/3"]);
  });

  it("누리소프트: 공고에 없는 내 기술을 알려 주고, Python을 더하면 필수 기술이 1/2가 된다", () => {
    const target = postingTarget(nuri);
    const first = matchPosting(target, refs("entry:career-main", "item:react", "item:typescript", "item:hackathon"));
    assert.deepEqual(counts(first), ["0/2", "0/2", "1/2"]);
    assert.deepEqual(first.extraSkills, ["React", "TypeScript"]);
    const second = matchPosting(target, refs("entry:career-main", "item:react", "item:typescript", "item:hackathon", "item:python"));
    assert.deepEqual(counts(second), ["1/2", "0/2", "1/2"]);
  });
});
