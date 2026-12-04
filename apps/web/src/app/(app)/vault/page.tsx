import type { Metadata } from "next";

import { PageHeader } from "@/components/ui";
import { VaultBrowser } from "@/components/vault-browser";
import { experiences } from "@/lib/mock-data";

export const metadata: Metadata = { title: "경험 보관함" };

export default function VaultPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        title="경험 보관함"
        description="샘플 경험을 선택해 상황·과제·행동·결과를 살펴보세요. 역량 태그를 누르면 관련 경험만 모아 볼 수 있어요."
      />
      <VaultBrowser items={experiences} />
    </div>
  );
}
