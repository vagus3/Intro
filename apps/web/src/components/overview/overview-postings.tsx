"use client";
import Link from "next/link";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { useAnswerDrafts } from "@/components/use-answer-drafts";
import { PostingReview } from "@/components/overview/posting-review";
import { PostingRow } from "@/components/overview/posting-row";
import { postingBodies } from "@/lib/answer-drafts";
import { postings } from "@/lib/mock-data";
import { missingProfile, profileLabel } from "@/lib/posting-gaps";
import { sortByDeadline } from "@/lib/posting-list";
import { useResumeRecord } from "@/lib/resume-store";

/** 지원 현황의 공고 목록. 저장한 답을 행과 점검이 함께 쓴다. */
export function OverviewPostings() {
  const t = useCopy();
  const english = useDisplayPreference("english");
  const drafts = useAnswerDrafts();
  const resume = useResumeRecord();
  // 이력서를 아직 불러오는 중이면 기본 정보 안내를 그리지 않는다.
  const profile = resume.status === "ready" ? resume.record.profile : null;
  const missing = missingProfile(profile).map((key) => profileLabel(key, english));
  const upcoming = sortByDeadline(postings);
  return (
    <>
      {profile && missing.length > 0 ? (
        <p className="sheet mb-3 px-5 py-3 text-sm text-ink-soft">
          {t("지원서에 공통으로 들어가는 기본 정보 중 비어 있는 칸:", "Missing basics used in every application:")}{" "}
          <span className="text-ink">{missing.join(" · ")}</span>{" "}
          <Link href="/dashboard" className="text-action">
            {t("이력서에서 채우기", "Fill in your résumé")}
          </Link>
        </p>
      ) : null}
      {upcoming.length > 0 ? (
        <ol className="sheet divide-y divide-rule">
          {upcoming.map((p) => {
            const bodies = postingBodies(drafts, p);
            return (
              <PostingRow
                key={p.id}
                posting={p}
                bodies={bodies}
                detail={<PostingReview posting={p} bodies={bodies} name={profile?.name} />}
              />
            );
          })}
        </ol>
      ) : (
        <p className="sheet p-5 text-sm text-ink-soft">
          아직 가져온 공고가 없어요. 공고를 가져오면 문항과 마감일을 여기에서 볼 수 있어요.
        </p>
      )}
    </>
  );
}
