// 실행: npm test  (이 파일은 ./x.ts 상대 경로로만 가져온다)
import assert from "node:assert/strict";
import { test } from "node:test";

import { answerKey, parseAnswerDrafts, postingBodies, withAnswer } from "./answer-drafts.ts";
import type { Posting } from "./mock-data.ts";

// 목 답만 쓰는 최소 fixture. Posting의 나머지 필드는 이 함수가 보지 않는다.
const posting = {
  id: "hanbit",
  questions: [
    { id: "q1", body: "목 답 1" },
    { id: "q2", body: "목 답 2" },
  ],
} as unknown as Pick<Posting, "id" | "questions">;

test("저장한 답이 목 답보다 우선하고, 빈 문자열 저장값도 유지한다", () => {
  const drafts = withAnswer({}, "hanbit", "q1", "고친 답");
  const bodies = postingBodies(drafts, posting);
  assert.equal(bodies.q1, "고친 답");
  assert.equal(bodies.q2, "목 답 2");
  assert.equal(postingBodies(withAnswer(drafts, "hanbit", "q2", ""), posting).q2, "");
  assert.equal(answerKey("hanbit", "q1"), "hanbit/q1");
});

test("저장소 값이 깨졌거나 모양이 다르면 버린다", () => {
  assert.deepEqual(parseAnswerDrafts(null), {});
  assert.deepEqual(parseAnswerDrafts("{not json"), {});
  assert.deepEqual(parseAnswerDrafts("[\"a\"]"), {});
  assert.deepEqual(parseAnswerDrafts(JSON.stringify({ "a/b": "글", "c/d": 3, "e/f": null })), { "a/b": "글" });
});
