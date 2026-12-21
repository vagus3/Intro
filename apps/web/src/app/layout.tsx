import type { Metadata, Viewport } from "next";

import { DisplayPreferences } from "@/components/display-preferences";
import { PushRegistrar } from "@/components/push-notifications";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

// 글꼴은 npm 패키지에서 셀프 호스팅(외부 CDN 없음 → CSP font-src 'self' 유지)
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/500.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "@fontsource/ibm-plex-sans-kr/700.css";
import "@fontsource-variable/hahmlet";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "intro — 한 번 정리한 경험으로 모든 공고에 맞춰 쓰는 자소서",
    template: "%s | intro",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // opengraph-image.png / twitter-image는 app/ 의 파일 규칙으로 자동 연결된다
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "ko_KR",
    title: "intro — 한 번 정리한 경험으로 모든 공고에 맞춰 쓰는 자소서",
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "intro — 한 번 정리한 경험으로 모든 공고에 맞춰 쓰는 자소서",
    description: SITE_DESCRIPTION,
  },
  // PWA: 홈 화면에 설치하면 마감 알림(Web Push)을 받을 수 있다. iOS는 홈 화면 설치 후에만 푸시가 동작한다.
  // 정적 미리보기 빌드에서도 쓰이도록 route가 아닌 정적 파일(public/manifest.webmanifest)로 둔다.
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full"><DisplayPreferences>{children}</DisplayPreferences><PushRegistrar /></body>
    </html>
  );
}
