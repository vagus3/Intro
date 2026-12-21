import type { Metadata } from "next";
import { OAuthConsent } from "@/components/oauth-consent";

// 앱 연결 동의 화면은 검색에 노출하지 않는다
export const metadata: Metadata = { title: "앱 연결", robots: { index: false, follow: false } };
export default function OAuthAuthorizePage() { return <OAuthConsent />; }
