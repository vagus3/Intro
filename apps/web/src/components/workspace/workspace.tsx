"use client";

import clsx from "clsx";
import { Check, ClipboardCopy, Layers, Minus, PenLine, Scissors, SpellCheck, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { useDisplayPreference } from "@/components/display-preferences";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { ManuscriptMeter } from "@/components/manuscript-meter";
import { answerProgress, limitUnit } from "@/lib/answer-progress";
import { AiMark, Button, Chip, DDay, LinkButton } from "@/components/ui";
import { MarkedEditor } from "@/components/workspace/marked-editor";
import { getExperience, ruleChips, SOURCE_LABEL, type Posting, type Question } from "@/lib/mock-data";
import { count, enableWasm, evaluate, getEngine, type CountRule } from "@/lib/text-rules";
import { overflowIndex } from "@/lib/text-rules/overflow";
import { saveAnswerDraft, usePostingBodies } from "@/components/use-answer-drafts";
import { useSession } from "@/components/auth/use-session";
import { streamWorkspaceDraft } from "@/lib/api";
import { useResumeRecord } from "@/lib/resume-store";
import { useItemsSnapshot } from "@/lib/vault-store";
import { bankCards } from "@/lib/vault-items";
import { buildDraftRequest, draftCandidates, evidenceFrom, postingSignals, type DraftDone, type DraftItem, type Evidence } from "@/lib/workspace-draft";

const AI_DRAFTS: Record<string, string> = {
  q2: `인턴으로 일하던 물류 스타트업에서 가장 어려웠던 문제는 배차 관제 대시보드의 첫 화면이 4초 넘게 걸리던 일이었습니다. 아침 배차 시간에는 담당자 여러 명이 동시에 화면을 새로 고치면서 불만이 계속 쌓였습니다.

처음에는 서버 응답이 느린 줄 알았지만, 렌더링을 프로파일링해 보니 원인은 브라우저에 있었습니다. 한 번에 2천 개가 넘는 행을 그리고, 필터를 바꿀 때마다 표 전체를 다시 그리고 있었습니다. 저는 화면에 보이는 행만 그리는 가상 스크롤을 적용하고, 값이 바뀌지 않은 행은 다시 계산하지 않도록 메모이제이션을 넣었습니다.

남은 문제는 데이터 크기였습니다. 백엔드 팀에 첫 화면에 필요한 열과 행만 먼저 내려 주는 방식을 제안했고, 두 차례 회의 끝에 API 응답을 화면 단위로 나누기로 합의했습니다. 변경 전후를 같은 조건에서 비교할 수 있도록 측정 스크립트도 함께 만들었습니다.

그 결과 첫 화면 표시 시간이 4.2초에서 1.6초로 줄었고, 담당자 설문에서 '느리다'는 응답은 절반 아래로 내려갔습니다. 성능 문제는 추측이 아니라 측정으로 시작해야 하고, 해결은 팀과 함께할 때 더 단단해진다는 것을 배웠습니다.`,
  q1: `한빛테크의 관제 화면은 현장에서 하루에도 수천 번 새로 고쳐집니다. 그 화면을 쓰는 사람이 기다리지 않게 만드는 일을 하고 싶어 지원했습니다.

물류 스타트업 인턴 시절, 배차 담당자들이 대시보드가 뜨기까지 4초 넘게 기다린다는 이야기를 들었습니다. 프로파일링으로 한 번에 2천 개가 넘는 행을 그린다는 원인을 찾았고, 가상 스크롤과 메모이제이션을 적용한 뒤 백엔드 팀과 API 응답을 화면 단위로 나눴습니다. 첫 화면 표시 시간은 1.6초로 줄었습니다. 성능 개선은 숫자 뒤에서 기다리는 사람을 보는 일이라는 것을 이때 배웠습니다.

해커톤에서는 휠체어 사용자를 위한 무장애 지도를 만들며 모든 기능을 키보드만으로 쓸 수 있게 설계했습니다. 접근성은 나중에 붙이는 기능이 아니라 처음부터 정하는 기본값이어야 합니다.

입사 후에는 관제 화면의 응답 속도와 접근성을 함께 재는 기준을 만들고, 현장의 불편을 지표로 바꾸는 프론트엔드 개발자가 되겠습니다.`,
};

const DRAFT_SOURCES: Record<string, string[]> = {
  q1: ["물류 스타트업 프론트엔드 인턴", "교내 해커톤 팀장"],
  q2: ["물류 스타트업 프론트엔드 인턴"],
};

const VERSIONS: Record<string, { label: string; when: string; ai: boolean }[]> = {
  q1: [
    { label: "직접 수정", when: "오늘 09:40", ai: false },
    { label: "AI 초안", when: "오늘 09:31", ai: true },
    { label: "직접 작성", when: "어제 23:10", ai: false },
  ],
  q3: [{ label: "직접 작성", when: "어제 22:15", ai: false }],
};

/** 문항 하나의 초안. 서버 초안은 고른 경험과 이유(evidence)를, 예시 초안은 예시 근거 제목을 담는다. */
type DraftState = { status: "idle" | "streaming" | "ready"; text: string; evidence: Evidence[]; sample?: boolean };
const IDLE: DraftState = { status: "idle", text: "", evidence: [] };
const sampleEvidence = (titles: string[]): Evidence[] => titles.map((title) => ({ id: title, title, reasons: [], cited: true }));

function measure(text: string, q: Question) {
  const counts = getEngine().count(text, q.rule);
  return { counts, status: evaluate(counts, q.limit) };
}

/** 빈 줄을 먼저 합치고, 그래도 넘치면 마지막 문장부터 덜어 낸다(로컬 시안용 규칙). */
function fitToLimit(text: string, q: Question): { text: string; note: string } {
  const before = measure(text, q).status.used;
  let next = text;
  if (q.rule.newline === "crlf") next = next.replace(/\n{2,}/g, "\n");
  let status = measure(next, q).status;
  if (!status.over) {
    return { text: next, note: `빈 줄을 합쳐 ${before - status.used}자를 줄였어요. 문장은 그대로예요.` };
  }
  const sentences = next.split(/(?<=[.!?다])\s+/);
  while (sentences.length > 1 && status.over) {
    sentences.pop();
    next = sentences.join(" ");
    status = measure(next, q).status;
  }
  return { text: next, note: `마지막 문장을 덜어 내 ${before - status.used}자를 줄였어요.` };
}

export function Workspace({ posting }: { posting: Posting }) {
  const reduceMotion = useDisplayPreference("reduceMotion");
  const [active, setActive] = useState(0);
  const bodies = usePostingBodies(posting);
  const setBody = (id: string, text: string) => { saveAnswerDraft(posting.id, id, text); };
  // 문항마다 초안을 따로 둔다: 다른 문항으로 옮겨도 초안이 남고, '모든 문항 초안 쓰기'가 문항별로 채운다
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [batch, setBatch] = useState<{ index: number; total: number } | null>(null);
  const session = useSession();
  const { record } = useResumeRecord();
  const itemSnap = useItemsSnapshot();
  const candidates = useMemo<DraftItem[]>(
    () => (itemSnap.status === "ready" ? draftCandidates(bankCards(record, itemSnap.value)) : []),
    [record, itemSnap.status, itemSnap.value],
  );
  const signals = postingSignals(posting);
  const skillRows = ([["필수", signals.required], ["우대", signals.preferred]] as const).filter(([, skills]) => skills.length > 0);
  const canUseAi = session.status === "authenticated" && candidates.length > 0;
  const abort = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title: string; description: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void;
  } | null>(null);
  const [engine, setEngine] = useState(getEngine().name);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const q = posting.questions[active];
  const draft = drafts[q.id] ?? IDLE;
  const busy = batch !== null || Object.values(drafts).some((d) => d.status === "streaming");
  const body = bodies[q.id] ?? "";
  const { counts, status } = measure(body, q);
  const lfUsed = count(body, { ...q.rule, newline: "lf" } as CountRule).chars_with_spaces;
  const crlfTrap = q.rule.newline === "crlf" && status.over && q.limit.basis === "with_spaces" && lfUsed <= q.limit.max;
  const overflowAt = useMemo(() => overflowIndex(body, q.rule, q.limit), [body, q]);
  const matchedTerms = posting.keywords.flatMap((k) => k.terms.filter((t) => body.includes(t)));

  useEffect(() => {
    // `npm run build:wasm`으로 public/wasm을 만든 뒤 NEXT_PUBLIC_TEXTRULES_WASM=1로 켠다
    if (process.env.NEXT_PUBLIC_TEXTRULES_WASM === "1") enableWasm().then((e) => setEngine(e.name));
    return () => {
      if (timer.current) clearInterval(timer.current);
      abort.current?.abort();
    };
  }, []);

  function setDraftFor(qid: string, next: DraftState | ((current: DraftState) => DraftState)) {
    setDrafts((all) => ({ ...all, [qid]: typeof next === "function" ? next(all[qid] ?? IDLE) : next }));
  }

  /** 다른 문항의 서버 초안이 인용한 경험. 다음 초안에서 되도록 피해 문항마다 다른 이야기를 쓴다. */
  function usedElsewhere(qid: string): string[] {
    return Object.entries(drafts)
      .filter(([id, d]) => id !== qid && !d.sample)
      .flatMap(([, d]) => d.evidence.filter((e) => e.cited).map((e) => e.id));
  }

  function selectQuestion(i: number) {
    setActive(i);
    setNotice(null);
  }

  function leaveDraft(action: () => void, confirmLabel: string) {
    if (draft.status === "idle") return action();
    setConfirmation({
      title: "작성 중인 초안을 버릴까요?",
      description: "문항에 적용하지 않은 초안이 사라져요. 현재 답변은 그대로 남아요.",
      confirmLabel, destructive: true, onConfirm: action,
    });
  }

  function discardDraft() {
    if (draft.status === "streaming") {
      if (timer.current) clearInterval(timer.current);
      abort.current?.abort();
    }
    setDraftFor(q.id, IDLE);
  }

  /**
   * 서버 AI로 문항 하나의 초안을 쓴다(저장하지 않음). 경험 후보를 보내면 서버가 문항·인재상·기술에 맞는
   * 경험을 골라 쓴다. 인용한 경험 id를 돌려주고, 실패하거나 멈추면 null.
   */
  async function streamRealDraft(question: Question, controller: AbortController, avoid: string[]): Promise<string[] | null> {
    const qid = question.id;
    let text = "";
    let cited: string[] | null = null;
    setDraftFor(qid, { status: "streaming", text: "", evidence: [] });
    try {
      await streamWorkspaceDraft(buildDraftRequest(posting, question, candidates, { avoid, name: record.profile.name }), {
        delta: (chunk) => { text += chunk; setDraftFor(qid, (current) => ({ ...current, status: "streaming", text })); },
        done: (data) => {
          const result = data as DraftDone;
          setDraftFor(qid, { status: "ready", text: result.text, evidence: evidenceFrom(result, candidates) });
          cited = result.cited_item_ids;
        },
        error: (detail) => {
          setDraftFor(qid, IDLE);
          setNotice(detail || "초안을 만들지 못했어요. 다시 시도해 주세요.");
        },
      }, controller.signal);
    } catch (cause) {
      setDraftFor(qid, IDLE);
      if (!controller.signal.aborted) {
        setNotice(cause instanceof Error && cause.message ? "서버에 연결하지 못해 초안을 만들지 못했어요." : "초안을 만들지 못했어요.");
      }
      return null;
    }
    return cited;
  }

  function startDraft(kind: "draft" | "polish") {
    const qid = q.id;
    setNotice(null);
    if (timer.current) clearInterval(timer.current);
    if (kind === "draft" && canUseAi) {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      void streamRealDraft(q, controller, usedElsewhere(qid));
      return;
    }
    if (kind === "draft" && session.status === "authenticated") {
      setNotice("내 이력서의 경력·프로젝트나 경험 보관함에 내용을 먼저 적어 주세요. 지금은 예시 초안을 보여 드려요.");
    }
    const full = AI_DRAFTS[qid] ?? AI_DRAFTS.q1;
    const evidence = sampleEvidence(DRAFT_SOURCES[qid] ?? DRAFT_SOURCES.q1);
    if (reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDraftFor(qid, { status: "ready", text: full, evidence, sample: true });
      return;
    }
    let i = 0;
    setDraftFor(qid, { status: "streaming", text: "", evidence, sample: true });
    timer.current = setInterval(() => {
      i = Math.min(full.length, i + (kind === "draft" ? 9 : 14));
      setDraftFor(qid, { status: i >= full.length ? "ready" : "streaming", text: full.slice(0, i), evidence, sample: true });
      if (i >= full.length && timer.current) clearInterval(timer.current);
    }, 30);
  }

  /** 적용 전 초안이 없는 문항을 차례로 쓴다. 앞 문항에서 쓴 경험은 다음 문항에서 되도록 피한다. */
  function askDraftAll() {
    if (!canUseAi) {
      setNotice(session.status === "authenticated"
        ? "내 이력서의 경력·프로젝트나 경험 보관함에 내용을 먼저 적어 주세요."
        : "로그인하면 모든 문항의 초안을 한 번에 쓸 수 있어요.");
      return;
    }
    const targets = posting.questions.filter((item) => (drafts[item.id] ?? IDLE).status !== "ready");
    if (targets.length === 0) {
      setNotice("모든 문항에 적용 전 초안이 있어요. 문항마다 확인하고 적용해 주세요.");
      return;
    }
    setConfirmation({
      title: `문항 ${targets.length}개의 초안을 차례로 쓸까요?`,
      description: `AI를 ${targets.length}번 써요. 문항마다 맞는 경험을 고르고, 앞 문항에서 쓴 경험은 되도록 피해요. 지금 쓴 답은 바뀌지 않고, 문항마다 확인한 뒤 적용해요.`,
      confirmLabel: "모든 문항 초안 쓰기",
      onConfirm: () => { void draftAll(targets); },
    });
  }

  async function draftAll(targets: Question[]) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setNotice(null);
    let avoid = usedElsewhere("");
    let made = 0;
    for (let n = 0; n < targets.length && !controller.signal.aborted; n++) {
      setBatch({ index: n, total: targets.length });
      const cited = await streamRealDraft(targets[n], controller, avoid);
      if (cited === null) break;
      made += 1;
      avoid = [...new Set([...avoid, ...cited])];
    }
    setBatch(null);
    if (made > 0) setNotice(`문항 ${made}개의 초안을 만들었어요. 문항마다 확인하고 적용해 주세요.`);
  }

  function stopDraftAll() {
    abort.current?.abort();
    setBatch(null);
  }

  function applyDraft() {
    setBody(q.id, draft.text);
    setDraftFor(q.id, IDLE);
    setNotice("AI 초안을 이 문항에 적용했어요.");
  }

  function fit() {
    const result = fitToLimit(body, q);
    if (result.text === body) { setNotice(result.note); return; }
    setConfirmation({
      title: "답변 분량을 줄일까요?", confirmLabel: "분량 줄이기",
      description: "문항 " + (active + 1) + "의 빈 줄을 합치고, 제한을 넘으면 뒤에서부터 문장을 덜어내요.",
      onConfirm: () => { setBody(q.id, result.text); setNotice(result.note); },
    });
  }

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      {/* 지원서 머리 */}
      <header className="flex flex-col gap-4 border-b border-rule pb-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <nav aria-label="경로" className="text-sm text-ink-soft">
            <Link href="/overview" className="text-action">
              지원 현황
            </Link>
            <span aria-hidden="true"> / </span>
            <span>{posting.company}</span>
          </nav>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-[-0.01em]">{posting.company}</h1>
            <span className="text-lg text-ink-soft">{posting.role}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <DDay days={posting.dday} />
            <span className="text-ink-soft">{posting.deadline} 마감</span>
            <Chip>{SOURCE_LABEL[posting.source]}</Chip>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href={`/vault?view=resumes&posting=${posting.id}`}>공고별 이력서</LinkButton>
          <Button variant="primary" onClick={() => setSubmitOpen(true)}>
            <ClipboardCopy size={16} aria-hidden="true" />
            제출 도우미
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[220px_minmax(0,1fr)_300px]">
        {/* 문항 목록 */}
        <nav aria-label="문항" className="min-w-0 xl:sticky xl:top-6 xl:self-start">
          <ol className="flex gap-2 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible">
            {posting.questions.map((item, i) => {
              const m = measure(bodies[item.id] ?? "", item);
              const progress = answerProgress(m.status, item.limit.basis);
              const selected = i === active;
              return (
                <li key={item.id} className="min-w-60 xl:min-w-0">
                  <button
                    type="button"
                    onClick={() => { if (i !== active) selectQuestion(i); }}
                    aria-current={selected ? "step" : undefined}
                    className={clsx(
                      "flex w-full flex-col gap-2 rounded-control border p-3 text-left transition-colors",
                      selected ? "border-ink bg-sheet" : "border-rule bg-sheet/60 hover:border-rule-strong",
                    )}
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-ink">문항 {i + 1}</span>
                      <span className="truncate text-sm text-ink-soft">{item.short}</span>
                    </span>
                    <ManuscriptMeter used={m.status.used} max={item.limit.max} basis={item.limit.basis} columns={25} cellSize={6} showLegend={false} />
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className={clsx("text-2xs", progress.tone === "over" ? "font-medium text-over" : "text-ink-soft")}>
                        {progress.label}
                      </span>
                      {drafts[item.id]?.status === "ready" && <Chip tone="accent">초안 있음</Chip>}
                      {drafts[item.id]?.status === "streaming" && <Chip>초안 쓰는 중</Chip>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* 작성 영역 */}
        <section aria-labelledby="question-prompt" className="flex min-w-0 flex-col gap-4">
          <div>
            <h2 id="question-prompt" className="text-lg font-semibold leading-snug">
              {q.prompt}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ruleChips(q).map((c) => (
                <Chip key={c}>{c}</Chip>
              ))}
              <Chip>
                제한 {q.limit.max.toLocaleString("ko-KR")}
                {limitUnit(q.limit.basis)}
              </Chip>
            </div>
          </div>

          <div className="sheet focus-within:border-ink">
            <MarkedEditor
              value={body}
              onChange={(v) => setBody(q.id, v)}
              terms={matchedTerms}
              overflowAt={overflowAt}
              label={`문항 ${active + 1} 답변`}
              placeholder="여기에 직접 쓰거나, 아래에서 경험을 골라 초안을 만들어 보세요."
            />
            <div className="flex flex-col gap-4 border-t border-rule px-6 py-5 sm:px-8">
              <ManuscriptMeter used={status.used} max={q.limit.max} basis={q.limit.basis} />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                <Stat label="공백 포함" value={counts.chars_with_spaces} />
                <Stat label="공백 제외" value={counts.chars_without_spaces} />
                <Stat
                  label={q.rule.encoding === "cp949" ? "바이트(한글 2)" : q.rule.encoding === "shift_jis" ? "바이트(SJIS)" : "바이트(UTF-8)"}
                  value={counts.bytes}
                  approximate={counts.approximate}
                />
                <Stat label="줄" value={counts.lines} />
              </dl>
            </div>
            {crlfTrap && (
              <p role="status" className="border-t border-over/20 bg-over-wash px-6 py-3 text-sm text-over sm:px-8">
                줄바꿈을 1자로 세면 {lfUsed}자지만, 이 사이트는 줄바꿈을 2자로 세서 {status.used}자예요.{" "}
                <button type="button" onClick={fit} className="font-semibold text-action">
                  빈 줄 합치기
                </button>
              </p>
            )}
          </div>

          {/* AI 작업 */}
          <div className="flex flex-col gap-3 rounded-sheet border border-dashed border-rule-strong p-4">
            <div className="flex flex-wrap gap-2">
              <Button id="generate-draft" variant="primary" onClick={() => leaveDraft(() => startDraft("draft"), "버리고 다시 쓰기")} disabled={busy}>
                <PenLine size={16} aria-hidden="true" />
                경험으로 초안 쓰기
              </Button>
              <Button id="generate-all" onClick={askDraftAll} disabled={busy}>
                <Layers size={16} aria-hidden="true" />
                모든 문항 초안 쓰기
              </Button>
              <Button onClick={fit} disabled={!status.over}>
                <Scissors size={16} aria-hidden="true" />
                분량 맞추기
              </Button>
              <Button onClick={() => leaveDraft(() => startDraft("polish"), "버리고 다시 쓰기")} disabled={!body || busy}>
                <SpellCheck size={16} aria-hidden="true" />
                문장 다듬기
              </Button>
              <LinkButton variant="quiet" href={`/vault?posting=${posting.id}`} scroll={false}>
                보관함에서 골라 추천 받기
              </LinkButton>
            </div>
            {batch && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-accent-wash px-3 py-2 text-sm text-accent">
                <span className="flex items-center gap-2">
                  <AiMark />
                  문항 {batch.index + 1}/{batch.total} 초안을 쓰는 중이에요
                </span>
                <Button variant="secondary" className="h-8 px-2.5" onClick={stopDraftAll}>
                  <Square size={14} aria-hidden="true" />
                  멈추기
                </Button>
              </div>
            )}
            <p className="flex items-center gap-2 text-2xs text-ink-soft">
              <AiMark />
              <span>생성형 AI 기능이에요. 문항·인재상에 맞는 경험을 골라 쓰고, 결과는 바로 반영되지 않아 적용 여부를 직접 고릅니다.</span>
            </p>
          </div>

          {notice && (
            <p role="status" className="flex items-center gap-2 text-sm text-grid-ink">
              <Check size={16} aria-hidden="true" />
              {notice}
            </p>
          )}

          {draft.status !== "idle" && (
            <section aria-label="AI 초안" aria-busy={draft.status === "streaming"} className="sheet overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-rule bg-desk/50 px-6 py-3 sm:px-8">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <AiMark />
                  {draft.status === "streaming"
                    ? draft.sample ? `경험 ${draft.evidence.length}개로 초안을 쓰는 중` : "문항에 맞는 경험을 골라 초안을 쓰는 중"
                    : draft.sample ? "예시 초안이에요" : "초안이 준비됐어요"}
                </span>
                <span className="text-2xs text-ink-soft">
                  {count(draft.text, q.rule).chars_with_spaces.toLocaleString("ko-KR")}자
                </span>
              </div>
              <p className="prose-writing whitespace-pre-wrap px-6 py-5 text-ink-soft sm:px-8">{draft.text}</p>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-6 py-3 sm:px-8">
                <p className="text-2xs text-ink-soft">
                  근거: {draft.evidence.filter((e) => e.cited).map((e) => e.title).join(", ") || (draft.status === "ready" ? "인용한 경험 없음" : "고르는 중")}
                  {draft.sample && session.status !== "authenticated" && " · 로그인하면 내 이력서 경험으로 써요"}
                </p>
                <div className="flex gap-2">
                  <Button variant="quiet" onClick={() => leaveDraft(discardDraft, "초안 버리기")}>
                    <X size={16} aria-hidden="true" />
                    버리기
                  </Button>
                  <Button variant="primary" onClick={() => {
                    if (!body || body === draft.text) { applyDraft(); return; }
                    setConfirmation({ title: "기존 답변을 초안으로 바꿀까요?", description: "문항 " + (active + 1) + "에 작성한 답변 전체가 이 초안으로 바뀌어요.", confirmLabel: "초안 적용", onConfirm: applyDraft });
                  }} disabled={draft.status !== "ready"}>
                    <Check size={16} aria-hidden="true" />
                    이 초안 적용
                  </Button>
                </div>
              </div>
            </section>
          )}
        </section>

        {/* 근거·키워드·버전 */}
        <aside className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-6 xl:self-start" aria-label="작성 도우미">
          <section aria-labelledby="company-fit-title">
            <h2 id="company-fit-title" className="mb-2 text-sm font-semibold">이 회사가 찾는 사람</h2>
            {signals.talent.length + signals.required.length + signals.preferred.length === 0 ? (
              <p className="text-sm text-ink-soft">
                공고에서 인재상·기술을 찾지 못했어요. 공고 가져오기에 ‘인재상:’ 줄을 붙여 넣으면 AI 초안이 그 기준으로 경험을 골라요.
              </p>
            ) : (
              <div className="sheet flex flex-col gap-3 p-3 text-sm">
                {signals.talent.length > 0 && (
                  <ul aria-label="인재상" className="flex flex-col gap-1.5">
                    {signals.talent.map((line) => (
                      <li key={line} className="font-serif leading-relaxed text-ink-soft">{line}</li>
                    ))}
                  </ul>
                )}
                {skillRows.map(([label, skills]) => (
                  <p key={label} className="flex flex-wrap items-center gap-1.5">
                    <span className="text-2xs text-ink-soft">{label}</span>
                    {skills.map((skill) => <Chip key={skill}>{skill}</Chip>)}
                  </p>
                ))}
                <p className="text-2xs text-ink-soft">AI 초안은 이 기준과 문항에 맞는 경험을 먼저 골라 써요.</p>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">이 답변의 근거</h2>
            {draft.evidence.length > 0 && !draft.sample ? (
              <ul aria-label="AI가 고른 경험" className="flex flex-col gap-2">
                {draft.evidence.map((e) => (
                  <li key={e.id} className="sheet p-3">
                    <p className="text-sm font-medium">{e.title}</p>
                    <p className="mt-1.5 flex flex-wrap gap-1">
                      <Chip tone={e.cited ? "accent" : "plain"}>{e.cited ? "초안에 씀" : "골랐지만 안 씀"}</Chip>
                      {e.reasons.map((reason) => <Chip key={reason} tone="mark">{reason}</Chip>)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : q.cited.length === 0 ? (
              <p className="text-sm text-ink-soft">아직 연결된 경험이 없어요. 초안을 만들면 사용한 경험이 여기에 표시돼요.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {q.cited.map((c) => {
                  const exp = getExperience(c.experienceId);
                  return (
                    <li key={c.experienceId} className="sheet p-3">
                      <Link href="/vault" className="text-sm font-medium text-action">
                        {exp?.title}
                      </Link>
                      <p className="mt-1 font-serif text-sm leading-relaxed text-ink-soft">{c.quote}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">공고 키워드</h2>
            <ul className="sheet divide-y divide-rule text-sm">
              {posting.keywords.map((k) => {
                const hit = k.terms.some((t) => body.includes(t));
                return (
                  <li key={k.label} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className={clsx(hit && "marker px-0.5")}>{k.label}</span>
                    {hit ? (
                      <span className="flex items-center gap-1 text-2xs text-grid-ink">
                        <Check size={14} aria-hidden="true" />
                        들어 있음
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-2xs text-ink-soft">
                        <Minus size={14} aria-hidden="true" />
                        없음
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-2xs text-ink-soft">키워드는 억지로 넣기보다, 맞는 경험이 있을 때만 쓰는 게 좋아요.</p>
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">버전 기록 예시</h2>
            {(VERSIONS[q.id] ?? []).length === 0 ? (
              <p className="text-sm text-ink-soft">저장한 버전이 없어요.</p>
            ) : (
              <ol className="flex flex-col gap-1.5 text-sm">
                {(VERSIONS[q.id] ?? []).map((v) => (
                  <li key={v.when} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      {v.ai ? <AiMark /> : <span className="inline-block h-5 w-[26px]" aria-hidden="true" />}
                      {v.label}
                    </span>
                    <span className="text-2xs text-ink-soft">{v.when}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <p className="text-2xs text-ink-faint">
            글자수는 {engine === "wasm" ? "Rust 엔진(WASM)" : "브라우저 엔진(TS)"}으로 세고, 저장할 때 서버가 같은 규칙으로 다시
            확인해요.
          </p>
          <p className="text-2xs text-ink-faint">고친 답변은 이 브라우저에 저장되고, 지원 현황의 점검에도 쓰여요.</p>
        </aside>
      </div>

      {confirmation && <ConfirmationDialog {...confirmation} fallbackFocusId="generate-draft" onDismiss={() => setConfirmation(null)} />}
      {submitOpen && <SubmitHelper posting={posting} bodies={bodies} onClose={() => setSubmitOpen(false)} />}
    </div>
  );
}

function Stat({ label, value, approximate = false }: { label: string; value: number; approximate?: boolean }) {
  return (
    <div className="flex flex-col">
      <dt className="whitespace-nowrap text-2xs text-ink-soft">{label}</dt>
      <dd className="whitespace-nowrap text-base font-semibold text-ink">
        {approximate && <span title="표 없이 계산한 근사치예요. 저장할 때 서버가 정확히 다시 셉니다.">≈</span>}
        {value.toLocaleString("ko-KR")}
      </dd>
    </div>
  );
}

function SubmitHelper({ posting, bodies, onClose }: { posting: Posting; bodies: Record<string, string>; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy(q: Question) {
    const text = bodies[q.id] ?? "";
    const out = q.rule.newline === "crlf" ? text.replace(/\r?\n/g, "\r\n") : text;
    try {
      await navigator.clipboard.writeText(out);
      setCopied(q.id);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="submit-title">
      <button type="button" className="absolute inset-0 bg-ink/30" aria-label="제출 도우미 닫기" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-md flex-col gap-6 overflow-y-auto bg-desk p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="submit-title" className="text-lg font-semibold">
              제출 도우미
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {SOURCE_LABEL[posting.source]} 지원서 칸에 붙여 넣을 수 있게 사이트 규칙대로 복사해요.
            </p>
          </div>
          <Button variant="quiet" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </Button>
        </div>

        <ol className="flex flex-col gap-3">
          {posting.questions.map((q, i) => {
            const m = measure(bodies[q.id] ?? "", q);
            const ok = m.status.used > 0 && !m.status.over;
            return (
              <li key={q.id} className="sheet flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    문항 {i + 1} {q.short}
                  </p>
                  <p className={clsx("text-2xs", ok ? "text-grid-ink" : "text-over")}>
                    {m.status.used === 0 ? "비어 있어요" : ok ? "제한 안에 들어와요" : `${Math.abs(m.status.remaining)}자 넘어요`}
                  </p>
                </div>
                <Button onClick={() => copy(q)} disabled={!ok}>
                  {copied === q.id ? <Check size={16} aria-hidden="true" /> : <ClipboardCopy size={16} aria-hidden="true" />}
                  {copied === q.id ? "복사됨" : "복사"}
                </Button>
              </li>
            );
          })}
        </ol>

        <div className="rounded-sheet border border-dashed border-rule-strong p-4 text-sm">
          <p className="font-medium">브라우저 확장으로 바로 채우기</p>
          <p className="mt-1 text-ink-soft">
            별도의 양식 채우기 화면에서 저장한 이력으로 입력할 내용을 검토하고 반영하세요.
          </p>
          <Link href="/apply-assist" className="text-action mt-3 inline-flex rounded-control border border-rule-strong px-3 py-2 font-semibold">저장한 이력으로 양식 채우기</Link>
        </div>
      </div>
    </div>
  );
}
