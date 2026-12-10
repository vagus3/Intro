import type { Metadata } from "next";

import { RedirectOnMount } from "@/components/redirect-on-mount";
import { LinkButton, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "지원 현황으로 이동" };

/**
 * 지원서 목록(/applications)은 지원 현황(/overview)으로 합쳤다.
 * 일반 빌드·dev·Vercel·Docker에서는 next.config.ts의 redirects가 먼저 처리하고, 이 화면은 정적 미리보기에서만 보인다.
 */
export default function ApplicationsMovedPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="지원서 목록은 지원 현황으로 옮겼어요"
        description="공고별 문항과 작성 상태를 이제 지원 현황에서 마감 순서대로 볼 수 있어요."
        actions={<LinkButton href="/overview" variant="primary">지원 현황으로 이동</LinkButton>}
      />
      <RedirectOnMount href="/overview" />
    </div>
  );
}
