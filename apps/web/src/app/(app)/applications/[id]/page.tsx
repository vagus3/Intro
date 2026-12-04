import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Workspace } from "@/components/workspace/workspace";
import { getPosting, postings } from "@/lib/mock-data";

export function generateStaticParams() {
  return postings.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: PageProps<"/applications/[id]">): Promise<Metadata> {
  const { id } = await params;
  const posting = getPosting(id);
  return { title: posting ? `${posting.company} 지원서` : "지원서" };
}

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const { id } = await params;
  const posting = getPosting(id);
  if (!posting) notFound();
  return <Workspace posting={posting} />;
}
