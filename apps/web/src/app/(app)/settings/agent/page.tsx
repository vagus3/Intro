import type { Metadata } from "next";
import { AgentAccess } from "@/components/agent-access";
export const metadata: Metadata = { title: "에이전트 연결" };
export default function AgentAccessPage() { return <AgentAccess />; }
