import type { Metadata } from "next";

import { CheckoutTop } from "@/components/billing/checkout";
import { CheckoutFail } from "@/components/billing/checkout-result";
import "../../billing.css";

export const metadata: Metadata = { title: "결제 실패", robots: { index: false } };

export default function Page() {
  return (
    <div className="checkout">
      <CheckoutTop />
      <CheckoutFail />
    </div>
  );
}
