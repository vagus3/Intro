import type { Metadata } from "next";

import { ExperienceGraph } from "@/components/vault/experience-graph";

export const metadata: Metadata = { title: "경험 그래프" };

export default function VaultGraphPage() {
  return <ExperienceGraph />;
}
