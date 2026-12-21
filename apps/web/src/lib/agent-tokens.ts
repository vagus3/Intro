import { api } from "./api";
import type { AgentBackup, AgentScope, AgentToken, CreatedAgentToken } from "./agent-token-model";

export { tokenStatus } from "./agent-token-model";
export type { AgentBackup, AgentScope, AgentToken, CreatedAgentToken } from "./agent-token-model";

export const SCOPES: { id: AgentScope; ko: string; en: string; koHelp: string; enHelp: string }[] = [
  { id: "resume:read", ko: "이력서", en: "Résumé", koHelp: "이름·연락처·학력·경력 등 이력서 내용을 읽어요.", enHelp: "Reads your résumé: name, contact details, education and work history." },
  { id: "bank:read", ko: "경험 보관함", en: "Experience bank", koHelp: "보관함 항목과 공고별 이력서를 읽어요.", enHelp: "Reads your bank items and per-posting résumés." },
  { id: "postings:read", ko: "지원 공고", en: "Postings", koHelp: "지원 공고와 문항, 작성한 답변을 읽어요.", enHelp: "Reads your postings, questions and written answers." },
  { id: "resume:write", ko: "이력서 수정", en: "Edit résumé", koHelp: "이력서를 통째로 바꿀 수 있어요. 바꾸기 전 내용은 자동으로 백업돼요.", enHelp: "Can replace your résumé. The previous content is backed up automatically." },
  { id: "bank:write", ko: "경험 보관함 수정", en: "Edit experience bank", koHelp: "보관함 항목과 공고별 이력서를 바꿀 수 있어요. 바꾸기 전 내용은 자동으로 백업돼요.", enHelp: "Can replace your bank items and per-posting résumés. The previous content is backed up automatically." },
];

export const WRITE_SCOPES: AgentScope[] = ["resume:write", "bank:write"];
export const isWriteScope = (id: AgentScope) => WRITE_SCOPES.includes(id);

const DOC_LABELS: Record<string, [string, string]> = {
  "resume:source": ["이력서 원본", "Résumé (source)"],
  "resume:ja": ["이력서 일본어", "Résumé (Japanese)"],
  "resume:en": ["이력서 영어", "Résumé (English)"],
  "bank:items": ["경험 보관함 항목", "Bank items"],
  "bank:variants": ["공고별 이력서", "Per-posting résumés"],
};
export const docLabel = (docType: string, english: boolean) => (DOC_LABELS[docType] ?? [docType, docType])[english ? 1 : 0];

export const DAY_CHOICES = [7, 30, 90] as const;

export const agentTokens = {
  list: () => api<AgentToken[]>("/agent-tokens"),
  create: (body: { name: string; scopes: AgentScope[]; days: number }) =>
    api<CreatedAgentToken>("/agent-tokens", { method: "POST", body: JSON.stringify(body) }),
  revoke: (id: string) => api<void>(`/agent-tokens/${id}`, { method: "DELETE" }),
  backups: () => api<AgentBackup[]>("/agent-backups"),
  restore: (id: string) => api<AgentBackup>(`/agent-backups/${id}/restore`, { method: "POST" }),
};

export type OAuthClientInfo = { client_id: string; name: string; redirect_host: string };

export const oauthConsent = {
  client: (clientId: string, redirectUri: string) =>
    api<OAuthClientInfo>(`/oauth/client?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}`),
  authorize: (body: { client_id: string; redirect_uri: string; scopes: AgentScope[]; code_challenge: string; resource: string }) =>
    api<{ redirect_to: string }>("/oauth/authorize", { method: "POST", body: JSON.stringify(body) }),
};
