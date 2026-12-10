import type { Metadata } from "next";

import { Checkout, CheckoutTop } from "@/components/billing/checkout";
import "../billing.css";

export const metadata: Metadata = { title: "결제", robots: { index: false } };

export default function Page() {
  return (
    <div className="checkout">
      <CheckoutTop />
      <Checkout />
    </div>
  );
}
