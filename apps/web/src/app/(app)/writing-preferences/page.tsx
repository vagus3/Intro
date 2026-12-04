import type { Metadata } from "next";
import { SystemSettings } from "@/components/system-settings";
export const metadata: Metadata = {title:"작성 환경"};
export default function WritingPreferencesPage() { return <SystemSettings editor />; }
