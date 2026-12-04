import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
export const metadata: Metadata = {title:"이용약관"};
export default function Page() { return <PolicyPage kind="terms"/>; }
