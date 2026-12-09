"use client";

import clsx from "clsx";
import { Check, ChevronDown, Info } from "lucide-react";
import { useMemo, useState } from "react";

import { Button, Chip, LinkButton } from "@/components/ui";
import { Dropdown } from "@/components/dropdown";
import { count, type LimitBasis } from "@/lib/text-rules";

const SAMPLE = `[한빛테크] 2026 하반기 신입 프론트엔드 개발자 채용
접수 기간: 2026.11.20 ~ 2026.12.02 18:00
지원 방법: 사람인 입사지원

자기소개서 문항
1. 한빛테크에 지원한 동기와 입사 후 이루고 싶은 목표를 작성해 주세요. (공백 포함 700자 이내)
2. 직무와 관련된 경험 중 가장 어려웠던 문제와 해결 과정을 구체적으로 작성해 주세요. (공백 포함 1,000자 이내)
3. 협업 과정에서 의견 충돌을 해결한 경험을 작성해 주세요. (500자 이내)

인재상: 현장 사용자의 불편을 끝까지 파고드는 사람, 동료와 기준을 맞추며 협업하는 사람
자격 요건: React, TypeScript

우대 사항: React, 웹 접근성, 데이터 시각화 경험`;

interface ParsedQuestion {
  prompt: string;
  max: number | null;
  basis: LimitBasis;
  basisStated: boolean;
}

/** 시안용 간단 파서. 실제로는 서버에서 구조화 추출(LLM + 검증 규칙)로 처리한다. */
function parse(text: string) {
  const company = text.match(/\[([^\]]+)\]/)?.[1] ?? "";
  const role = text.match(/\]\s*(?:\d{4}\s*\S+\s*)?(.+?)\s*채용/)?.[1] ?? "";
  const deadline = text.match(/~\s*([\d.]+\s*[\d:]*)/)?.[1]?.trim() ?? "";
  const questions: ParsedQuestion[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*\d+[.)]\s*(.+?)\s*\(([^)]*)\)\s*$/);
    if (!m) continue;
    const spec = m[2];
    const num = spec.match(/([\d,]+)\s*(자|바이트|byte|단어|words?)/i);
    const isBytes = /바이트|byte/i.test(spec);
    const isWords = /단어|\bwords?\b/i.test(spec);
    const basis: LimitBasis = isBytes ? "bytes" : isWords ? "words" : /공백\s*제외/.test(spec) ? "without_spaces" : "with_spaces";
    questions.push({
      prompt: m[1],
      max: num ? Number(num[1].replace(/,/g, "")) : null,
      basis,
      basisStated: isBytes || isWords || /공백\s*(포함|제외)/.test(spec),
    });
  }
  const keywords = (text.match(/우대\s*사항\s*:\s*(.+)/)?.[1] ?? "")
    .split(/[,·]/)
    .map((s) => s.replace(/경험$/, "").trim())
    .filter(Boolean);
  const talent = splitList(text.match(/^\s*(인재상|이런 분을 찾아요|求める人物像)\s*[:：]\s*(.+)$/m)?.[2]);
  const required = splitList(text.match(/^\s*(자격\s*요건|필수\s*(?:기술|사항|역량)?|必須)\s*[:：]\s*(.+)$/m)?.[2]);
  return { company, role, deadline, questions, keywords, talent, required };
}

function splitList(text: string | undefined) {
  return (text ?? "").split(/[,·、]/).map((s) => s.trim()).filter(Boolean);
}

const PROBE = "가나다 라마\n바사😀😀";
const CANDIDATES = [
  { label: "공백 포함, 줄바꿈 1자", value: count(PROBE, { unit: "grapheme" }).chars_with_spaces },
  { label: "공백 포함, 줄바꿈 2자", value: count(PROBE, { unit: "grapheme", newline: "crlf" }).chars_with_spaces },
  { label: "이모지를 2자로 셈(JS length)", value: count(PROBE, { unit: "utf16" }).chars_with_spaces },
  { label: "공백 제외", value: count(PROBE, {}).chars_without_spaces },
];

export function PostingImport() {
  const [mode, setMode] = useState<"text" | "link">("text");
  const [text, setText] = useState(SAMPLE);
  const [parsed, setParsed] = useState(() => parse(SAMPLE));
  const [newline, setNewline] = useState<Record<number, "lf" | "crlf">>({ 2: "crlf" });
  const [observed, setObserved] = useState("");
  const match = useMemo(() => CANDIDATES.filter((c) => String(c.value) === observed.trim()), [observed]);

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section aria-labelledby="step1" className="flex flex-col gap-4">
        <h2 id="step1" className="flex items-baseline gap-3 text-base font-semibold">
          <span className="text-ink-faint">1</span> 공고 붙여넣기
        </h2>
        <div role="tablist" aria-label="가져오는 방법" className="flex gap-1 rounded-control border border-rule bg-sheet p-1 text-sm">
          {(
            [
              ["text", "본문 붙여넣기"],
              ["link", "보고 있는 공고에서"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={mode === key}
              onClick={() => setMode(key)}
              className={clsx("h-8 flex-1 rounded-[6px] px-3", mode === key ? "bg-ink text-white" : "text-ink-soft hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "text" ? (
          <>
            <label htmlFor="posting-text" className="sr-only">
              공고 본문
            </label>
            <textarea
              id="posting-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={14}
              className="sheet w-full resize-y p-4 text-sm leading-relaxed outline-none focus:border-ink"
            />
            <Button variant="primary" className="self-start" onClick={() => setParsed(parse(text))}>
              문항 찾기
            </Button>
          </>
        ) : (
          <div className="sheet p-5 text-sm">
            <p className="font-medium">브라우저 확장으로 가져오기</p>
            <p className="mt-1 text-ink-soft">
              채용 사이트에서 공고를 연 상태로 확장 버튼을 누르면, 내 화면에 보이는 문항만 읽어 와요. intro 서버가 채용 사이트를 대신
              긁어 오지 않습니다.
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="step2" className="flex flex-col gap-4">
        <h2 id="step2" className="flex items-baseline gap-3 text-base font-semibold">
          <span className="text-ink-faint">2</span> 찾은 내용 확인
        </h2>
        <div className="sheet divide-y divide-rule">
          <dl className="grid gap-4 p-5 sm:grid-cols-3">
            <div>
              <dt className="text-2xs text-ink-soft">회사</dt>
              <dd className="font-semibold">{parsed.company || "찾지 못했어요"}</dd>
            </div>
            <div>
              <dt className="text-2xs text-ink-soft">직무</dt>
              <dd className="font-semibold">{parsed.role || "찾지 못했어요"}</dd>
            </div>
            <div>
              <dt className="text-2xs text-ink-soft">마감</dt>
              <dd className="font-semibold">{parsed.deadline || "찾지 못했어요"}</dd>
            </div>
          </dl>
          <ol className="flex flex-col divide-y divide-rule">
            {parsed.questions.map((q, i) => (
              <li key={i} className="flex flex-col gap-3 p-5">
                <p>
                  <span className="mr-2 font-semibold">문항 {i + 1}</span>
                  {q.prompt}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Chip tone="grid">
                    {q.max ? `${q.max.toLocaleString("ko-KR")}${q.basis === "bytes" ? "바이트" : q.basis === "words" ? " 단어" : "자"}` : "분량 없음"}
                  </Chip>
                  {q.basisStated ? (
                    <Chip>{q.basis === "without_spaces" ? "공백 제외" : q.basis === "bytes" ? "바이트" : q.basis === "words" ? "단어 수" : "공백 포함"}</Chip>
                  ) : (
                    <Chip tone="mark">공백 포함 여부 확인 필요</Chip>
                  )}
                  <div className="newline-choice ml-auto flex flex-wrap items-center gap-2 text-ink-soft">
                    <label id={"newline-"+i+"-label"} htmlFor={"newline-"+i}>줄바꿈</label>
                    <Dropdown<"lf" | "crlf"> id={"newline-"+i}
                      value={newline[i] ?? "lf"}
                      options={[{value:"lf",label:"1자로 셈"},{value:"crlf",label:"2자로 셈"}]}
                      onChange={value => setNewline(previous => ({...previous,[i]:value}))}/>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2 p-5 text-sm">
            <span className="text-ink-soft">우대 키워드</span>
            {parsed.keywords.map((k) => (
              <Chip key={k} tone="mark">
                {k}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-rule p-5 text-sm">
            <span className="text-ink-soft">인재상</span>
            {parsed.talent.length ? parsed.talent.map((k) => <Chip key={k}>{k}</Chip>) : <span className="text-ink-faint">찾지 못했어요</span>}
            <span className="ml-2 text-ink-soft">필수 기술</span>
            {parsed.required.length ? parsed.required.map((k) => <Chip key={k}>{k}</Chip>) : <span className="text-ink-faint">찾지 못했어요</span>}
          </div>
        </div>

        <details className="sheet group p-5 text-sm">
          <summary className="disclosure-trigger font-medium">
            <Info size={16} className="text-ink-soft" aria-hidden="true" />이 사이트가 글자수를 어떻게 세는지 맞춰 보기
            <ChevronDown size={16} aria-hidden="true" className="dropdown-chevron"/>
          </summary>
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-ink-soft">아래 시험 문장을 지원서 칸에 붙여 넣고, 사이트에 표시된 글자수를 적어 주세요.</p>
            <pre className="prose-writing rounded-control bg-desk px-4 py-3 text-base">{PROBE}</pre>
            <label className="flex items-center gap-3">
              <span className="text-ink-soft">사이트에 표시된 숫자</span>
              <input
                inputMode="numeric"
                value={observed}
                onChange={(e) => setObserved(e.target.value)}
                className="h-9 w-24 rounded-control border border-rule-strong bg-sheet px-3 outline-none focus:border-ink"
              />
            </label>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {CANDIDATES.map((c) => {
                const hit = match.includes(c);
                return (
                  <li
                    key={c.label}
                    className={clsx(
                      "flex items-center justify-between rounded-control border px-3 py-2",
                      hit ? "border-grid-ink bg-grid-wash text-grid-ink" : "border-rule text-ink-soft",
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {hit && <Check size={14} aria-hidden="true" />}
                      {c.label}
                    </span>
                    <span className="font-medium">{c.value}</span>
                  </li>
                );
              })}
            </ul>
            <p className="text-2xs text-ink-soft">확인한 규칙은 이 사이트의 다른 공고에도 기본값으로 쓰여요.</p>
          </div>
        </details>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-soft">
            <span className="mr-2 font-semibold text-ink-faint">3</span>
            지원서를 만들면 문항마다 원고지 미터가 붙어요.
          </p>
          <LinkButton href="/applications/hanbit-frontend" variant="primary">
            지원서 만들기
          </LinkButton>
        </div>
      </section>
    </div>
  );
}
