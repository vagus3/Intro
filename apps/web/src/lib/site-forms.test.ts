// 실행: npm test  (사이트 양식 기준 표: 서버 사본과 같은지, 사이트 목록과 맞는지, 분량 기본값)
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import catalog from "../../public/bridge/job-sites.json" with { type: "json" };
import table from "./site-forms.json" with { type: "json" };
import { countingLabel, essayRule, fieldLabel, siteForm, siteForms } from "./site-forms.ts";

const serverCopy = new URL("../../../api/intro/formspec/site_forms.json", import.meta.url);

test("서버와 같은 표를 쓴다", { skip: !existsSync(serverCopy) && "서버 코드가 없는 환경" }, () => {
  assert.deepEqual(JSON.parse(readFileSync(serverCopy, "utf8")), table);
});

test("채용 사이트 목록의 사이트는 모두 양식 기준이 있다", () => {
  assert.deepEqual(new Set(siteForms.map(form => form.id)), new Set(catalog.map(site => site.id)));
  for (const form of siteForms) {
    for (const key of form.fields) assert.notEqual(fieldLabel(key).ko, key, `${form.id}: ${key} 이름표`);
    if (form.status === "verified") assert.ok(form.sources.length && form.checked, `${form.id}: 출처`);
  }
});

test("분량 기본값은 textrules 규칙과 읽을 수 있는 이름으로 나온다", () => {
  assert.deepEqual(essayRule("saramin"), { rule: { unit: "grapheme", newline: "lf", encoding: "utf8" }, basis: "with_spaces", status: "assumed" });
  assert.equal(essayRule("company"), undefined);
  assert.equal(countingLabel(siteForm("saramin")!).ko, "공백 포함, 줄바꿈 1자");
  assert.deepEqual(siteForm("greenhouse")?.required, ["first_name", "last_name", "email"]);
});
