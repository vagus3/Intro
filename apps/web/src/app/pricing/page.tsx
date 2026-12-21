import type { Metadata } from "next";

import { PricingPage } from "@/components/billing/pricing-page";
import "../landing.css";
import "../billing.css";

export const metadata: Metadata = {
  title: "요금제",
  alternates: { canonical: "/pricing" },
  description: "intro 요금제: Free, Lite, Frontier. 이력서 작성과 자동 채우기는 무료, AI를 더 많이·더 좋은 모델로 쓰려면 Lite나 Frontier.",
};

export default function Page() {
  return <PricingPage />;
}
