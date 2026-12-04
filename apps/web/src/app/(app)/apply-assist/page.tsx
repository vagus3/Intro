import type { Metadata } from "next";
import { FormAssistant } from "@/components/form-assistant";

export const metadata: Metadata = { title: "채용 양식에 작성" };
export default function ApplyAssistPage() { return <FormAssistant />; }
