import { KeyRound, ShieldCheck, EyeOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PostingRow } from "@/components/overview/posting-row";
import { Chip, SectionTitle } from "@/components/ui";
import { experiences, persona, postings, recentResults } from "@/lib/mock-data";
import { sortByDeadline } from "@/lib/posting-list";

export const metadata: Metadata = { title: "지원 현황" };

const COMPETENCIES = [
  { name: "문제해결", count: 3 },
  { name: "협업", count: 2 },
  { name: "성능 개선", count: 1 },
  { name: "리더십", count: 1 },
  { name: "도전", count: 0 },
];

export default function DashboardPage() {
  const upcoming = sortByDeadline(postings);
  const thisWeek = upcoming.filter((p) => p.dday <= 7).length;
  const maxComp = Math.max(...COMPETENCIES.map((c) => c.count), 1);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        {/* 목데이터의 D-day·마감일이 11월 29일(일) 기준이라 날짜도 고정한다. 실제 공고 데이터로 바꿀 때 D-day와 함께 계산한다. */}
        <p className="text-ink-soft">11월 29일 일요일</p>
        <h1 className="max-w-3xl font-serif text-[2rem] font-semibold leading-snug tracking-[-0.015em] sm:text-[2.25rem]">
          {persona.firstName} 님, 7일 안에 마감되는 지원서가 {thisWeek}건 있어요.
        </h1>
      </header>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="applications-heading">
          <SectionTitle aside={<Link href="/postings/new" className="text-action">공고 가져오기</Link>}>
            <span id="applications-heading">진행 중인 지원서</span>
          </SectionTitle>
          <p className="mb-3 text-sm text-ink-soft">마감이 가까운 순서로 보여 드려요.</p>
          {upcoming.length > 0 ? (
            <ol className="sheet divide-y divide-rule">{upcoming.map((p) => <PostingRow key={p.id} posting={p} />)}</ol>
          ) : (
            <p className="sheet p-5 text-sm text-ink-soft">아직 가져온 공고가 없어요. 공고를 가져오면 문항과 마감일을 여기에서 볼 수 있어요.</p>
          )}
        </section>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="vault-heading">
            <SectionTitle aside={<Link href="/vault" className="text-action">보관함 열기</Link>}>
              <span id="vault-heading">경험 보관함</span>
            </SectionTitle>
            <div className="sheet p-5">
              <p className="text-ink">
                경험 카드 <strong className="font-semibold">{experiences.length}개</strong>로 지원서 {postings.length}곳을 쓰고 있어요.
              </p>
              <p className="mt-1 text-sm text-ink-soft">자주 묻는 역량별로 연결된 경험 수예요.</p>
              <ul className="mt-4 flex flex-col gap-2.5">
                {COMPETENCIES.map((c) => (
                  <li key={c.name} className="grid grid-cols-[72px_minmax(0,1fr)_28px] items-center gap-3 text-sm">
                    <span className="text-ink">{c.name}</span>
                    <span className="h-1.5 rounded-full bg-desk">
                      <span
                        className="block h-full rounded-full bg-ink/80"
                        style={{ width: `${(c.count / maxComp) * 100}%` }}
                      />
                    </span>
                    <span className={c.count === 0 ? "font-medium text-over" : "text-ink-soft"}>{c.count}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-rule pt-3 text-sm text-ink-soft">
                &lsquo;도전&rsquo;을 묻는 문항이 3곳에 있는데 연결된 경험이 없어요.{" "}
                <Link href="/vault" className="font-medium text-ink text-action">
                  경험 추가하기
                </Link>
              </p>
            </div>
          </section>

          <section aria-labelledby="security-heading">
            <SectionTitle>
              <span id="security-heading">이번 달 데이터 보호</span>
            </SectionTitle>
            <ul className="sheet flex flex-col gap-3 p-5 text-sm">
              <li className="flex gap-3">
                <EyeOff size={17} className="mt-0.5 shrink-0 text-grid-ink" aria-hidden="true" />
                <span>
                  AI 초안 요청 14건 모두 <strong className="font-semibold">이름·연락처를 가린 채</strong> 보냈어요.
                </span>
              </li>
              <li className="flex gap-3">
                <KeyRound size={17} className="mt-0.5 shrink-0 text-grid-ink" aria-hidden="true" />
                <span>패스키로만 로그인했어요. 마지막 로그인: 오늘 09:12</span>
              </li>
              <li className="flex gap-3">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-grid-ink" aria-hidden="true" />
                <span>
                  운영자가 내 데이터를 연 기록은 없어요.{" "}
                  <Link href="/settings/security" className="text-action">
                    접근 기록
                  </Link>
                </span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="results-heading">
            <SectionTitle>
              <span id="results-heading">결과</span>
            </SectionTitle>
            <ul className="sheet divide-y divide-rule text-sm">
              {recentResults.map((r) => (
                <li key={r.company} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span>
                    <span className="font-medium">{r.company}</span> <span className="text-ink-soft">{r.role}</span>
                  </span>
                  <Chip tone={r.result === "서류 합격" ? "grid" : "plain"}>{r.result}</Chip>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
