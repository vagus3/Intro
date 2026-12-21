import type { Metadata } from "next";

import { AppSidebar } from "@/components/app-sidebar";
import { PaymentIssueBanner } from "@/components/billing/payment-issue";

import { WelcomeInvite } from "@/components/welcome-invite";
import { WritingTabs } from "@/components/writing-tabs";

// 로그인 후 화면은 검색에 노출하지 않는다
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PaymentIssueBanner />
      <div className="flex flex-1 flex-col lg:flex-row">
        <AppSidebar />
        <main id="main" className="min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
          <WritingTabs />
          {children}
        </main>
        <WelcomeInvite />
      </div>
    </div>
  );
}
