import { KeyRound, ShieldCheck, EyeOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ManuscriptMeter } from "@/components/manuscript-meter";
import { Chip, DDay, LinkButton, SectionTitle } from "@/components/ui";
import { experiences, persona, postings, recentResults, SOURCE_LABEL } from "@/lib/mock-data";
import { count, evaluate } from "@/lib/text-rules";

export const metadata: Metadata = { title: "지원 현황" };

function postingProgress(postingId: string) {
  const p = postings.find((x) => x.id === postingId)!;
  const isDone = (q: (typeof p.questions)[number]) => !!q.body && !evaluate(count(q.body, q.rule), q.limit).over;
  const next = p.questions.find((q) => !isDone(q));
  return { done: p.questions.filter(isDone).length, total: p.questions.length, next };
}

const COMPETENCIES = [
  { name: "문제해결", count: 3 },
  { name: "협업", count: 2 },
  { name: "성능 개선", count: 1 },
  { name: "리더십", count: 1 },
  { name: "도전", count: 0 },
];

export default function DashboardPage() {
  const upcoming = [...postings].sort((a, b) => a.dday - b.dday);
  const thisWeek = upcoming.filter((p) => p.dday <= 7).length;
  const maxComp = Math.max(...COMPETENCIES.map((c) => c.count), 1);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <p className="text-ink-soft">11월 29일 일요일</p>
        <h1 className="max-w-3xl font-serif text-[2rem] font-semibold leading-snug tracking-[-0.015em] sm:text-[2.25rem]">
          {persona.firstName} 님, 7일 안에 마감되는 지원서가 {thisWeek}건 있어요.
        </h1>
      </header>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="deadline-heading">
          <SectionTitle aside={<Link href="/applications" className="text-action">전체 보기</Link>}>
            <span id="deadline-heading">마감 순서</span>
          </SectionTitle>
          <ol className="sheet divide-y divide-rule">
            {upcoming.map((p) => {
              const { done, total, next } = postingProgress(p.id);
              const current = next ?? p.questions[p.questions.length - 1];
              const cur = evaluate(count(current.body, current.rule), current.limit);
              return (
                <li key={p.id} className="grid gap-4 p-5 sm:grid-cols-[72px_minmax(0,1fr)_auto] sm:items-center">
                  <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
                    <DDay days={p.dday} size="lg" />
                    <span className="text-2xs text-ink-soft">{p.deadline.split(" ").slice(0, 2).join(" ")}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-ink">{p.company}</h3>
                      <span className="text-ink-soft">{p.role}</span>
                      <Chip>{SOURCE_LABEL[p.source]}</Chip>
                    </div>
                    <p className="mt-2 text-sm text-ink-soft">
                      문항 {done}/{total} 완료
                      {next ? (
                        <>
                          , 다음 문항: <span className="text-ink">{next.short}</span>
                          {cur.over ? <span className="text-over"> ({Math.abs(cur.remaining)}자 초과)</span> : null}
                        </>
                      ) : (
                        ", 모두 제한 안에 들어왔어요"
                      )}
                    </p>
                    <div className="mt-2">
                      <ManuscriptMeter used={cur.used} max={cur.max} basis={current.limit.basis} columns={35} cellSize={7} showLegend={false} />
                    </div>
                  </div>
                  <LinkButton href={`/applications/${p.id}`} variant={p.dday <= 3 ? "primary" : "secondary"}>
                    이어 쓰기
                  </LinkButton>
                </li>
              );
            })}
          </ol>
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
