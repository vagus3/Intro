import type { Metadata } from "next";
import { AccountSettings } from "@/components/auth/account-settings";

export const metadata: Metadata = { title: "계정" };
export default function AccountPage() { return <AccountSettings />; }
