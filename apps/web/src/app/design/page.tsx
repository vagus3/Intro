import type { Metadata } from "next";
import { DesignCatalog } from "@/components/design-catalog";

export const metadata: Metadata = {
  title: "디자인 시스템",
  robots: { index: false, follow: false },
};

export default function DesignPage() {
  return <DesignCatalog />;
}
