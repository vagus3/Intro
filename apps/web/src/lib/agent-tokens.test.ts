import assert from "node:assert/strict";
import { test } from "node:test";

import { tokenStatus, type AgentToken } from "./agent-token-model.ts";

const base: AgentToken = {
  id: "1", name: "t", prefix: "intro_at_abc", scopes: ["resume:read"],
  created_at: "2026-12-01T00:00:00Z", expires_at: "2026-12-31T00:00:00Z", last_used_at: null, revoked_at: null,
};
const now = Date.parse("2026-12-21T00:00:00Z");

test("a live token is active", () => assert.equal(tokenStatus(base, now), "active"));
test("a token past its expiry is expired", () => assert.equal(tokenStatus({ ...base, expires_at: "2026-12-20T00:00:00Z" }, now), "expired"));
test("revoking wins over expiry", () =>
  assert.equal(tokenStatus({ ...base, revoked_at: "2026-12-10T00:00:00Z", expires_at: "2026-12-20T00:00:00Z" }, now), "revoked"));
