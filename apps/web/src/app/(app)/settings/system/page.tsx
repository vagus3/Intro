import type { Metadata } from "next";
import { SystemSettings } from "@/components/system-settings";
export const metadata: Metadata = {title:"시스템 설정"};
export default function SettingsPage() { return <SystemSettings />; }
