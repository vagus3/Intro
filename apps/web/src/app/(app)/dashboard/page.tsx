import type { Metadata } from "next";
import { ResumeEditor } from "@/components/resume-editor";

export const metadata: Metadata = { title: "내 자기소개서" };
export default function DashboardPage() { return <ResumeEditor />; }
