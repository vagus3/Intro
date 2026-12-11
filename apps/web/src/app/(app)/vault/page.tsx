import type { Metadata } from "next";
import { Suspense } from "react";

import { VaultWorkspace } from "@/components/vault/vault-workspace";

export const metadata: Metadata = { title: "경험 보관함" };

export default function VaultPage() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8">
      <Suspense fallback={<div className="sheet h-64" aria-busy="true" />}>
        <VaultWorkspace />
      </Suspense>
    </div>
  );
}
