import type { Metadata } from "next";

import { CheckoutTop } from "@/components/billing/checkout";
import { CheckoutSuccess } from "@/components/billing/checkout-result";
import "../../billing.css";

export const metadata: Metadata = { title: "결제 완료", robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
  return (
    <div className="checkout">
      <CheckoutTop />
      <CheckoutSuccess />
    </div>
  );
}
