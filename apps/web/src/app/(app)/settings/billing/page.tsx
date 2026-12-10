import type { Metadata } from "next";

import { BillingSettings } from "@/components/billing/billing-settings";
import "../../../billing.css";

export const metadata: Metadata = { title: "구독·사용량" };

export default function Page() {
  return <BillingSettings />;
}
