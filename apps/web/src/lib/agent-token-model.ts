export type AgentScope = "resume:read" | "bank:read" | "postings:read" | "resume:write" | "bank:write";

export type AgentBackup = {
  id: string;
  doc_type: string;
  version_before: number;
  reason: "agent" | "restore";
  token_name: string;
  created_at: string;
};

export type AgentToken = {
  id: string;
  name: string;
  prefix: string;
  scopes: AgentScope[];
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  client_name?: string | null;
};

export type CreatedAgentToken = AgentToken & { token: string };

export type TokenStatus = "active" | "expired" | "revoked";
export function tokenStatus(token: AgentToken, now = Date.now()): TokenStatus {
  if (token.revoked_at) return "revoked";
  return new Date(token.expires_at).getTime() <= now ? "expired" : "active";
}
