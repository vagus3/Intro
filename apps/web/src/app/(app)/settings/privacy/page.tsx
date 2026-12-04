import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
export const metadata: Metadata = {title:"개인정보처리방침"};
export default function Page() { return <PolicyPage kind="privacy"/>; }
