import { api } from "./api";
import type { AgentScope, AgentToken, CreatedAgentToken } from "./agent-token-model";

export { tokenStatus } from "./agent-token-model";
export type { AgentScope, AgentToken, CreatedAgentToken } from "./agent-token-model";

export const SCOPES: { id: AgentScope; ko: string; en: string; koHelp: string; enHelp: string }[] = [
  { id: "resume:read", ko: "이력서", en: "Résumé", koHelp: "이름·연락처·학력·경력 등 이력서 내용을 읽어요.", enHelp: "Reads your résumé: name, contact details, education and work history." },
  { id: "bank:read", ko: "경험 보관함", en: "Experience bank", koHelp: "보관함 항목과 공고별 이력서를 읽어요.", enHelp: "Reads your bank items and per-posting résumés." },
  { id: "postings:read", ko: "지원 공고", en: "Postings", koHelp: "지원 공고와 문항, 작성한 답변을 읽어요.", enHelp: "Reads your postings, questions and written answers." },
];

export const DAY_CHOICES = [7, 30, 90] as const;

export const agentTokens = {
  list: () => api<AgentToken[]>("/agent-tokens"),
  create: (body: { name: string; scopes: AgentScope[]; days: number }) =>
    api<CreatedAgentToken>("/agent-tokens", { method: "POST", body: JSON.stringify(body) }),
  revoke: (id: string) => api<void>(`/agent-tokens/${id}`, { method: "DELETE" }),
};
