import type { Metadata } from "next";

import { HelpCenter } from "@/components/help/help-center";

export const metadata: Metadata = { title: "고객센터" };

export default function HelpPage() {
  return <HelpCenter />;
}
