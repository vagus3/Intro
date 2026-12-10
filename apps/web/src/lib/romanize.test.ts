// 실행: npm test
import assert from "node:assert/strict";
import { test } from "node:test";

import { romanizeName } from "./romanize.ts";

test("한국어 이름을 영문 이름과 성으로 제안한다", () => {
  const cases: [string, string, string][] = [
    ["김지원", "Jiwon", "Kim"], ["박서연", "Seoyeon", "Park"], ["이민호", "Minho", "Lee"], ["최지우", "Jiu", "Choi"],
    ["정우성", "Useong", "Jung"], ["배용준", "Yongjun", "Bae"], ["손흥민", "Heungmin", "Son"],
    ["강다니엘", "Daniel", "Kang"], ["남궁민", "Min", "Namgung"], ["황보혜정", "Hyejeong", "Hwangbo"],
    ["이 수현", "Suhyeon", "Lee"], ["김연아", "Yeona", "Kim"],
  ];
  for (const [name, given, family] of cases) assert.deepEqual(romanizeName(name), {family, given}, name);
});

test("받침이 다음 음절로 넘어가는 연음을 적용한다", () => {
  assert.equal(romanizeName("한 민아")?.given, "Mina");
  assert.equal(romanizeName("김한영")?.given, "Hanyeong");
  assert.equal(romanizeName("김은앙")?.given, "Eunang");
  assert.equal(romanizeName("김값어")?.given, "Gapseo");
});

test("성만 있거나 한글이 아니면 제안하지 않는다", () => {
  assert.deepEqual(romanizeName("김"), {family:"Kim", given:""});
  assert.equal(romanizeName("Kim Jiwon"), null);
  assert.equal(romanizeName("金智媛"), null);
  assert.equal(romanizeName(""), null);
});
