// 실행: npm test  (Node 22.18+의 타입 제거 기능으로 TS를 그대로 실행)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { count, type CountRule } from "./count.ts";

interface CountCase {
  name: string;
  text: string;
  rule: CountRule;
  expect: Record<string, number>;
  skip?: string[];
}

const vectors = JSON.parse(
  readFileSync(new URL("../../../../../fixtures/textrules-vectors.json", import.meta.url), "utf8"),
) as { count: CountCase[] };

for (const c of vectors.count) {
  test(`count: ${c.name}`, { skip: c.skip?.includes("ts") ? "TS 폴백은 근사치만 지원" : false }, () => {
    const got = count(c.text, c.rule) as unknown as Record<string, number>;
    for (const [field, want] of Object.entries(c.expect)) {
      assert.equal(got[field], want, `${c.name}.${field}`);
    }
  });
}

test("근사치 표시: 한자는 CP949 표 없이 정확히 셀 수 없음", () => {
  assert.equal(count("韓國", { encoding: "cp949" }).approximate, true);
  assert.equal(count("한글", { encoding: "cp949" }).approximate, false);
});
