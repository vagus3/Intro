import type { AgentScope } from "./agent-token-model";

export const ALL_SCOPES: AgentScope[] = ["resume:read", "bank:read", "postings:read", "resume:write", "bank:write"];
const WRITE: AgentScope[] = ["resume:write", "bank:write"];
const DEFAULT_SCOPES: AgentScope[] = ["resume:read", "bank:read", "postings:read"];

export type ConsentRequest = {
  clientId: string;
  redirectUri: string;
  scopes: AgentScope[];
  codeChallenge: string;
  resource: string;
  state: string;
};

/** 앱이 보낸 /oauth/authorize 주소를 읽는다. 규격에 맞지 않으면 null(이때는 앱으로 돌려보내지 않는다). */
export function parseConsentRequest(search: string): ConsentRequest | null {
  const query = new URLSearchParams(search);
  const clientId = query.get("client_id") ?? "";
  const redirectUri = query.get("redirect_uri") ?? "";
  const codeChallenge = query.get("code_challenge") ?? "";
  if (!clientId || !redirectUri || query.get("response_type") !== "code") return null;
  if (query.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) return null;
  const asked = (query.get("scope") ?? "").split(/\s+/).filter(Boolean);
  if (asked.some(scope => !ALL_SCOPES.includes(scope as AgentScope))) return null;
  const scopes = asked.length ? (Array.from(new Set(asked)) as AgentScope[]) : DEFAULT_SCOPES;
  return { clientId, redirectUri, scopes, codeChallenge, resource: query.get("resource") ?? "", state: query.get("state") ?? "" };
}

export const isWrite = (scope: AgentScope) => WRITE.includes(scope);

/** 앱으로 돌아갈 주소(거절·오류용). 이미 쿼리가 있어도 이어 붙인다. */
export function redirectWith(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  return url.toString();
}

/** 서버가 준 주소(code 포함)에 state를 붙인다. */
export function withState(redirectTo: string, state: string): string {
  return state ? redirectWith(redirectTo, { state }) : redirectTo;
}
