import type { Metadata } from "next";
import { SocialError } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "소셜 로그인 오류" };
export default function SocialErrorPage() { return <SocialError />; }
