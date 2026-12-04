import type { Metadata } from "next";

import { PageHeader } from "@/components/ui";
import { PostingImport } from "@/components/posting-import";

export const metadata: Metadata = { title: "공고 가져오기" };

export default function NewPostingPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        title="공고 가져오기"
        description="공고 본문을 붙여 넣으면 회사, 마감일, 자소서 문항과 분량 제한을 찾아 지원서를 만들어 드려요."
      />
      <PostingImport />
    </div>
  );
}
