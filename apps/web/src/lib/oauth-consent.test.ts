import assert from "node:assert/strict";
import test from "node:test";

import { parseConsentRequest, redirectWith, withState } from "./oauth-consent.ts";

const CH = "a".repeat(43);
const base = (extra = "") => `client_id=c1&redirect_uri=${encodeURIComponent("https://claude.ai/cb")}&response_type=code&code_challenge=${CH}&code_challenge_method=S256${extra}`;

test("정상 요청을 읽고 범위가 없으면 읽기 범위로 시작한다", () => {
  const req = parseConsentRequest("?" + base("&state=xyz"));
  assert.ok(req);
  assert.equal(req.clientId, "c1");
  assert.equal(req.state, "xyz");
  assert.deepEqual(req.scopes, ["resume:read", "bank:read", "postings:read"]);
});

test("요청한 범위만 쓰고 모르는 범위는 거부한다", () => {
  assert.deepEqual(parseConsentRequest("?" + base("&scope=resume:read%20bank:write"))?.scopes, ["resume:read", "bank:write"]);
  assert.equal(parseConsentRequest("?" + base("&scope=drafts:generate")), null);
});

test("PKCE S256과 response_type=code가 아니면 거부한다", () => {
  assert.equal(parseConsentRequest("?" + base().replace("S256", "plain")), null);
  assert.equal(parseConsentRequest("?" + base().replace("response_type=code", "response_type=token")), null);
  assert.equal(parseConsentRequest("?" + base().replace(CH, "short")), null);
  assert.equal(parseConsentRequest("?client_id=c1"), null);
});

test("돌아갈 주소에 값을 붙인다", () => {
  assert.equal(redirectWith("https://a.test/cb?x=1", { error: "access_denied", state: "s" }), "https://a.test/cb?x=1&error=access_denied&state=s");
  assert.equal(withState("https://a.test/cb?code=abc", "s"), "https://a.test/cb?code=abc&state=s");
  assert.equal(withState("https://a.test/cb?code=abc", ""), "https://a.test/cb?code=abc");
});
