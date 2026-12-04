import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";

import { Chip, DDay, LinkButton, PageHeader } from "@/components/ui";
import { answerProgress } from "@/lib/answer-progress";
import { postings, recentResults, SOURCE_LABEL } from "@/lib/mock-data";
import { count, evaluate } from "@/lib/text-rules";

export const metadata: Metadata = { title: "지원서" };

const STATUS_LABEL = { draft: "작성 중", ready: "제출 준비", submitted: "제출 완료", passed: "서류 합격" } as const;
// 버튼 이름은 눌렀을 때 할 일로: 쓰는 중이면 이어 쓰기, 다 썼으면 검토, 낸 뒤에는 보기만
const ACTION_LABEL = { draft: "이어 쓰기", ready: "검토하기", submitted: "답변 보기", passed: "답변 보기" } as const;

export default function ApplicationsPage() {
  const sorted = [...postings].sort((a, b) => a.dday - b.dday);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        title="지원서"
        description="공고마다 문항과 글자수 규칙이 달라요. 마감이 가까운 순서로 보여 드려요."
        actions={<LinkButton href="/postings/new" variant="primary">공고 가져오기</LinkButton>}
      />

      <div className="sheet overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">진행 중인 지원서</caption>
          <thead className="border-b border-rule text-2xs text-ink-soft">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">마감</th>
              <th scope="col" className="px-5 py-3 font-medium">회사·직무</th>
              <th scope="col" className="px-5 py-3 font-medium">문항</th>
              <th scope="col" className="px-5 py-3 font-medium">상태</th>
              <th scope="col" className="px-5 py-3"><span className="sr-only">작업</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {sorted.map((p) => (
              <tr key={p.id} className="align-top">
                <td className="px-5 py-4">
                  <DDay days={p.dday} />
                  <div className="text-2xs text-ink-soft">{p.deadline.split(" ").slice(0, 2).join(" ")}</div>
                </td>
                <td className="px-5 py-4">
                  <Link href={`/applications/${p.id}`} className="font-semibold text-action">
                    {p.company}
                  </Link>
                  <div className="text-ink-soft">{p.role}</div>
                  <div className="mt-1.5">
                    <Chip>{SOURCE_LABEL[p.source]}</Chip>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <ol className="flex flex-col gap-2">
                    {p.questions.map((q, i) => {
                      const progress = answerProgress(evaluate(count(q.body, q.rule), q.limit), q.limit.basis);
                      return (
                        <li key={q.id} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-x-2.5">
                          <span className="text-2xs tabular-nums text-ink-faint" aria-hidden="true">{i + 1}</span>
                          <span className="text-ink" title={q.prompt} lang={p.source === "mynavi" ? "ja" : undefined}>
                            {q.short}
                          </span>
                          <span className={clsx("whitespace-nowrap text-2xs", progress.tone === "over" ? "font-medium text-over" : "text-ink-soft")}>
                            {progress.label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </td>
                <td className="px-5 py-4">
                  <Chip tone={p.status === "ready" ? "grid" : "plain"}>{STATUS_LABEL[p.status]}</Chip>
                </td>
                <td className="px-5 py-4 text-right">
                  <LinkButton href={`/applications/${p.id}`} aria-label={`${p.company} 지원서 ${ACTION_LABEL[p.status]}`}>
                    {ACTION_LABEL[p.status]}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section>
        <h2 className="mb-3 text-base font-semibold">결과가 나온 지원서</h2>
        <ul className="flex flex-wrap gap-2">
          {recentResults.map((r) => (
            <li key={r.company} className="sheet flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="font-medium">{r.company}</span>
              <span className="text-ink-soft">{r.role}</span>
              <Chip tone={r.result === "서류 합격" ? "grid" : "plain"}>{r.result}</Chip>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
