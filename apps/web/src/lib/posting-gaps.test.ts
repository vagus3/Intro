// 실행: npm test  (이 파일은 ./x.ts 상대 경로로만 가져온다. 목데이터에 기대지 않고 인라인 fixture를 쓴다)
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Posting } from "./mock-data.ts";
import { checkPosting, checkQuestion, describeGap, findPlaceholder, missingProfile } from "./posting-gaps.ts";

const ko = (text: string) => text;
type Fixture = Pick<Posting, "id" | "questions">;
const question = (id: string, body: string, limit: { max: number; basis?: "with_spaces" | "bytes" }, rule = {}) =>
  ({ id, prompt: id, short: id, body, limit: { basis: "with_spaces", ...limit }, rule }) as unknown as Fixture["questions"][number];

test("분량 안의 답은 문제가 없다", () => {
  const check = checkQuestion(question("q1", "가".repeat(80), { max: 100 }, { newline: "lf" }), 0, "가".repeat(80));
  assert.deepEqual(check.gaps, []);
});

test("빈 답은 empty 하나만 낸다", () => {
  const posting: Fixture = { id: "p", questions: [question("q2", "", { max: 100 })] };
  assert.deepEqual(checkPosting(posting).questions[0].gaps.map((g) => g.kind), ["empty"]);
});

test("초과는 넘은 만큼 알려 준다(crlf 줄바꿈 포함)", () => {
  const body = "가".repeat(49) + "\n" + "나";
  const q = question("q3", body, { max: 50 }, { newline: "crlf" });
  const check = checkQuestion(q, 0, body);
  assert.deepEqual(check.gaps, [{ kind: "over", by: 2 }]);
  assert.equal(describeGap(check.gaps[0], q.limit.basis, ko), "2자 초과");
});

test("바이트 기준 분량 부족은 비율과 함께 알려 준다", () => {
  const body = "가".repeat(100);
  const q = question("q4", body, { max: 600, basis: "bytes" }, { encoding: "cp949", newline: "crlf" });
  const check = checkQuestion(q, 0, body);
  assert.deepEqual(check.gaps, [{ kind: "short", used: 200, max: 600, percent: 33 }]);
  assert.equal(describeGap(check.gaps[0], "bytes", ko), "분량이 적어요 (200/600바이트, 33%)");
});

test("열린 문항 수와 막는 문제 수를 센다", () => {
  const posting: Fixture = {
    id: "p",
    questions: [
      question("q1", "가".repeat(80), { max: 100 }),
      question("q2", "", { max: 100 }),
      question("q3", "가".repeat(49) + "\n" + "나", { max: 50 }, { newline: "crlf" }),
      question("q4", "가".repeat(100), { max: 600, basis: "bytes" }, { encoding: "cp949" }),
    ],
  };
  const result = checkPosting(posting);
  assert.equal(result.open, 3);
  assert.equal(result.blocking, 2);
});

test("분량 70% 경계: 175자는 부족하지 않고 174자는 부족하다", () => {
  const at = checkQuestion(question("b", "가".repeat(175), { max: 250 }), 0, "가".repeat(175));
  const under = checkQuestion(question("b", "가".repeat(174), { max: 250 }), 0, "가".repeat(174));
  assert.equal(at.gaps.some((g) => g.kind === "short"), false);
  assert.equal(under.gaps.some((g) => g.kind === "short"), true);
});

test("저장한 답(bodies)이 목 답보다 우선하고, 빈 문자열도 빈 답이다", () => {
  const posting: Fixture = { id: "p", questions: [question("q1", "가".repeat(80), { max: 100 })] };
  assert.deepEqual(checkPosting(posting, { q1: "가".repeat(20) }).questions[0].gaps.map((g) => g.kind), ["short"]);
  assert.deepEqual(checkPosting(posting, { q1: "" }).questions[0].gaps.map((g) => g.kind), ["empty"]);
});

test("Shift_JIS로 보낼 수 없는 글자를 찾는다", () => {
  const body = "学生時代に力を入れました。한글";
  const q = question("q5", body, { max: 400 }, { encoding: "shift_jis" });
  const check = checkQuestion(q, 0, body);
  assert.deepEqual(check.gaps.map((g) => g.kind), ["encoding", "short"]);
  assert.equal(check.gaps[0].kind === "encoding" && check.gaps[0].chars, 2);
});

test("채우지 않은 표시를 찾는다", () => {
  for (const sample of ["{{NAME_1}}입니다", "[E1]", "○○기업", "OO기업의", "(회사명)에", "TODO"]) {
    assert.ok(findPlaceholder(sample), sample);
  }
});

test("영문 단어 속 대문자 묶음은 채우지 않은 표시가 아니다", () => {
  for (const sample of ["OOP 설계", "GOOD", "5XX 오류", "XXL"]) {
    assert.equal(findPlaceholder(sample), null, sample);
  }
});

test("비어 있는 기본 정보 키를 찾는다", () => {
  assert.deepEqual(missingProfile({ name: "김지원", email: "", phone: " ", region: "서울특별시" }), ["email", "phone"]);
  assert.deepEqual(missingProfile({ name: "김지원", email: "a@example.com", phone: "010-1234-5678", region: "서울특별시" }), []);
  assert.deepEqual(missingProfile({ name: "김지원", email: "a@example.com", phone: "010-1234-5678" }), ["address"]);
  assert.deepEqual(missingProfile(null), []);
});
