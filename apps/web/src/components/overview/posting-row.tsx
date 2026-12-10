import clsx from "clsx";
import type { ReactNode } from "react";
import { Chip, DDay, LinkButton } from "@/components/ui";
import { answerProgress } from "@/lib/answer-progress";
import { SOURCE_LABEL, type Posting } from "@/lib/mock-data";
import { postingAction, shortDeadline, STATUS_LABEL } from "@/lib/posting-list";
import { count, evaluate } from "@/lib/text-rules";

/**
 * 지원 현황의 공고 한 줄. <ol> 안에서 쓴다(<li>를 돌려준다).
 * 휴대폰: 마감 → 회사·문항 → 상태·버튼 → detail 순서로 쌓인 카드. sm 이상: [마감 | 회사·문항 | 상태·버튼] 3열.
 * detail: 공고별 추가 영역(덜 쓴 부분, AI 피드백 등). 다음 줄에서 2~3열 너비를 차지한다.
 *   상태가 필요한 UI는 "use client" 컴포넌트로 만들어 넘기고, 여러 개는 <>…</>로 묶는다.
 */
export function PostingRow({ posting: p, detail, bodies }: { posting: Posting; detail?: ReactNode; bodies?: Record<string, string> }) {
  const action = postingAction(p);
  const lang = p.source === "mynavi" ? "ja" : undefined;
  return (
    <li className="grid grid-cols-1 gap-x-5 gap-y-3 p-5 sm:grid-cols-[72px_minmax(0,1fr)_auto]">
      <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
        <DDay days={p.dday} size="lg" />
        <span className="text-2xs text-ink-soft">{shortDeadline(p.deadline)}</span>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="font-semibold text-ink">{p.company}</h3>
          <span className="text-ink-soft" lang={lang}>{p.role}</span>
          <Chip>{SOURCE_LABEL[p.source]}</Chip>
        </div>
        <ol className="mt-3 flex flex-col gap-2 text-sm">
          {p.questions.map((q, i) => {
            const progress = answerProgress(evaluate(count(bodies?.[q.id] ?? q.body, q.rule), q.limit), q.limit.basis);
            return (
              <li key={q.id} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-x-2.5">
                <span className="text-2xs tabular-nums text-ink-faint" aria-hidden="true">{i + 1}</span>
                <span className="text-ink" title={q.prompt} lang={lang}>{q.short}</span>
                <span className={clsx("whitespace-nowrap text-2xs", progress.tone === "over" ? "font-medium text-over" : "text-ink-soft")}>{progress.label}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-start">
        <Chip tone={p.status === "ready" ? "grid" : "plain"}>{STATUS_LABEL[p.status]}</Chip>
        <LinkButton href={`/applications/${p.id}`} variant={action.primary ? "primary" : "secondary"} aria-label={action.ariaLabel}>{action.label}</LinkButton>
      </div>
      {detail ? <div className="min-w-0 sm:col-start-2 sm:col-end-4">{detail}</div> : null}
    </li>
  );
}
