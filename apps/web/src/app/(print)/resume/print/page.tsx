import type { Metadata } from "next";

import { ResumePrint } from "@/components/resume-print";

export const metadata: Metadata = { title: "이력서 PDF" };

export default function ResumePrintPage() {
  return <ResumePrint />;
}
