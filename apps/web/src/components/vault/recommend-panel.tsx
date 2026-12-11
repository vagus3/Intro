"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useSession } from "@/components/auth/use-session";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { AiMark, Chip } from "@/components/ui";
import type { Posting } from "@/lib/mock-data";
import { RecommendError, requestRecommendation } from "@/lib/recommend";
import { applyRecommendation, createVariant, selectionOrder } from "@/lib/resume-variants";
import type { BankCard } from "@/lib/vault-items";
import { LIMITS } from "@/lib/vault-items";
import { postingTarget, recommendRequest, type Recommendation } from "@/lib/vault-match";
import { useVariantsSnapshot, variantStore } from "@/lib/vault-store";

import { MatchSummary } from "./match-summary";

type Props = {
  /** 고른 카드. 비어 있으면 '바로 확인'은 보관함 전체로 본다. */
  selected: BankCard[];
  allCards: BankCard[];
  posting: Posting;
  name: string;
  /** 이 공고의 용어를 채우는 카드를 골라 담는다. */
  onPick: () => void;
  canPick: boolean;
};

const RELEVANCE = { high: ["잘 맞아요", "Strong fit"], medium: ["보통", "Some fit"], low: ["약해요", "Weak fit"] } as const;

/** 맞는 공고 사이드바에서 펼친 공고 한 곳의 내용: 바로 확인, 맞는 경험 담기, 공고별 이력서, AI 추천. */
export function PostingDetail({ selected, allCards, posting, name, onPick, canPick }: Props) {
  const t = useCopy();
  const router = useRouter();
  const session = useSession();
  const variantSnap = useVariantsSnapshot();
  const [asking, setAsking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ key: string; result: Recommendation } | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: RecommendError } | null>(null);
  const [applyError, setApplyError] = useState("");

  const postingId = posting.id;
  const target = postingTarget(posting);
  const basis = selected.length ? selected : allCards;
  const key = `${selected.map(card => card.ref).join("|")}#${postingId}`;
  const result = done?.key === key ? done.result : null;
  const error = failed?.key === key ? failed.error : null;
  const canAsk = selected.length >= 1 && selected.length <= 20;
  const existing = variantSnap.value.find(v => v.posting === postingId);
  const refsOf = (cards: BankCard[]) => new Set(cards.map(card => card.ref));
  const resumeHref = `/vault?view=resumes&posting=${encodeURIComponent(postingId)}`;

  async function ask() {
    setAsking(false);
    setBusy(true);
    setFailed(null);
    try {
      const body = recommendRequest(target, selected, name);
      setDone({ key, result: await requestRecommendation(body, refsOf(selected)) });
    } catch (caught) {
      setFailed({ key, error: caught instanceof RecommendError ? caught : new RecommendError("unavailable") });
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    setApplying(false);
    if (!result) return;
    const now = new Date().toISOString();
    const valid = refsOf(allCards);
    const variants = variantSnap.value;
    if (existing) {
      variantStore.change(current => current.map(v => (v.id === existing.id ? applyRecommendation(v, result, valid, now) : v)));
    } else {
      if (variants.length >= LIMITS.variants) {
        setApplyError(t("공고별 이력서는 30개까지 만들 수 있어요.", "You can keep up to 30 résumés by posting."));
        return;
      }
      const base = createVariant({ id: posting.id, company: posting.company, role: posting.role }, allCards, now, crypto.randomUUID());
      variantStore.change(current => [...current, applyRecommendation(base, result, valid, now)]);
    }
    router.push(resumeHref, { scroll: false });
  }

  const dialogDescription = t(
    `선택한 항목 ${selected.length}개와 ${posting.company} 공고의 인재상·기술·문항을 AI 서버로 보내 어떤 항목을 어떻게 쓸지 추천받아요. 이름·이메일·전화번호는 가린 채 보내고, 서버는 내용을 저장하지 않아요. 링크와 첨부 파일은 보내지 않아요.`,
    `We'll send the ${selected.length} selected items and the talent, skills and questions for ${posting.company} to the AI server for advice. Name, email and phone are hidden before sending, and the server doesn't store the content. Links and attachments are not sent.`,
  );

  function build() {
    if (variantSnap.value.length >= LIMITS.variants) {
      setApplyError(t("공고별 이력서는 30개까지 만들 수 있어요.", "You can keep up to 30 résumés by posting."));
      return;
    }
    const now = new Date().toISOString();
    const base = createVariant({ id: posting.id, company: posting.company, role: posting.role }, allCards, now, crypto.randomUUID());
    variantStore.change(current => [...current, { ...base, order: selectionOrder(selected) }]);
    router.push(resumeHref, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-5 border-t border-rule pt-4">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-soft">
          {selected.length
            ? t(`고른 경험 ${selected.length}개로 비교했어요. AI 없이 이 기기에서 계산해요.`, `Compared with your ${selected.length} picked items, on this device without AI.`)
            : t("보관함 전체로 비교했어요. AI 없이 이 기기에서 계산해요.", "Compared with your whole library, on this device without AI.")}
        </p>
        <MatchSummary target={target} cards={basis} />
      </div>

      <div className="flex flex-col gap-2">
        <button type="button" disabled={!canPick} onClick={onPick} className="h-10 rounded-control border border-accent bg-accent-wash px-4 text-sm font-semibold text-accent disabled:border-rule disabled:bg-desk disabled:text-ink-soft">
          {t("이 공고에 맞는 경험 담기", "Pick the experiences that fit")}
        </button>
        {!canPick ? <p className="text-sm text-ink-soft">{t("이 공고와 이어지는 경험이 아직 없어요.", "Nothing in your library connects to this posting yet.")}</p> : null}
        {existing ? (
          <Link href={resumeHref} scroll={false} className="inline-flex h-10 items-center justify-center rounded-control border border-rule-strong px-4 text-sm font-medium hover:border-ink">
            {t("공고별 이력서 열기", "Open the résumé for this posting")}
          </Link>
        ) : (
          <button type="button" disabled={selected.length === 0} onClick={build} className="h-10 rounded-control border border-rule-strong px-4 text-sm font-medium hover:border-ink disabled:opacity-50">
            {selected.length ? t(`고른 ${selected.length}개로 공고별 이력서 만들기`, `Build a résumé from the ${selected.length} picked`) : t("경험을 고르면 공고별 이력서를 만들 수 있어요", "Pick items to build a résumé for this posting")}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3" aria-busy={busy || undefined}>
        <h3 className="flex items-center gap-2 font-semibold">
          {t("AI 추천", "AI recommendation")} <AiMark />
        </h3>
        {session.status === "loading" ? (
          <button type="button" disabled className="h-10 rounded-full bg-ink/40 px-5 text-sm text-white">
            {t("AI 추천 받기", "Get AI recommendation")}
          </button>
        ) : session.status === "unavailable" ? (
          <p className="text-sm text-ink-soft">{t("AI 추천 서버에 연결할 수 없어요. ‘바로 확인’ 결과는 그대로 볼 수 있어요.", "The AI server can't be reached. The quick check above still works.")}</p>
        ) : session.status === "anonymous" ? (
          <p className="text-sm text-ink-soft">
            {t("AI 추천은 로그인한 뒤 쓸 수 있어요.", "AI advice is available after you sign in.")}{" "}
            <Link href="/auth/login?next=%2Fvault" className="underline underline-offset-4">{t("로그인", "Sign in")}</Link>
          </p>
        ) : (
          <>
            {!canAsk ? (
              <p className="text-sm text-ink-soft">{t("경험을 1~20개 고르면 받을 수 있어요.", "Pick 1 to 20 items to get advice.")}</p>
            ) : null}
            <button
              type="button"
              disabled={!canAsk || busy}
              onClick={() => setAsking(true)}
              className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white disabled:opacity-40"
            >
              {busy ? t("추천을 만드는 중…", "Preparing advice…") : result ? t("다시 받기", "Ask again") : t("AI 추천 받기", "Get AI recommendation")}
            </button>
          </>
        )}

        {error ? (
          <p role="alert" className="text-sm text-over">
            {error.reason === "login" ? (
              <>
                {t("로그인이 만료됐어요. 다시 로그인하세요.", "Your sign-in expired. Sign in again.")}{" "}
                <Link href="/auth/login?next=%2Fvault" className="underline underline-offset-4">{t("로그인", "Sign in")}</Link>
              </>
            ) : error.reason === "busy" ? t("AI 요청이 많아요. 잠시 후 다시 시도하세요.", "Too many AI requests. Try again shortly.")
            : error.reason === "failed" ? t("추천을 만들지 못했어요. 다시 시도해 주세요.", "Couldn't make advice. Try again.")
            : error.reason === "invalid" ? (error.detail || t("보낼 수 없는 내용이 있어요.", "Some content can't be sent."))
            : t("AI 추천 서버에 연결할 수 없어요. 잠시 후 다시 시도하세요.", "The AI server can't be reached. Try again shortly.")}
          </p>
        ) : null}

        {result ? (
          <div id="recommend-result" tabIndex={-1} className="flex flex-col gap-4 text-sm">
            <p className="prose-writing font-serif text-base leading-relaxed">{result.fit_summary}</p>
            <ol className="flex flex-col gap-3">
              {result.suggested_order.map(id => {
                const row = result.per_item.find(entry => entry.id === id);
                const card = allCards.find(c => c.ref === id);
                if (!row || !card) return null;
                const [ko, en] = RELEVANCE[row.relevance];
                return (
                  <li key={id} className="flex flex-col gap-1 border-t border-rule pt-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={row.relevance === "high" ? "font-semibold" : undefined}>{card.title || t("제목 없는 항목", "Untitled item")}</span>
                      <Chip>{t(ko, en)}</Chip>
                    </p>
                    {row.how_to_use ? <p className="text-ink-soft">{row.how_to_use}</p> : null}
                    {row.target_question !== null ? <p className="text-2xs text-ink-soft">{t(`추천 문항: 문항 ${row.target_question + 1}`, `Suggested question: ${row.target_question + 1}`)}</p> : null}
                  </li>
                );
              })}
            </ol>
            {result.gaps.length ? (
              <div>
                <h4 className="font-semibold">{t("보완하면 좋은 점", "Worth strengthening")}</h4>
                <ul className="list-disc pl-5">{result.gaps.map(gap => <li key={gap}>{gap}</li>)}</ul>
              </div>
            ) : null}
            {result.per_item.length < selected.length ? (
              <p className="text-ink-soft">{t(`AI가 평가하지 않은 항목 ${selected.length - result.per_item.length}개`, `${selected.length - result.per_item.length} items weren't rated by the AI`)}</p>
            ) : null}
            <p className="text-2xs text-ink-soft">{t("AI 추천은 참고용이에요. 없는 경험을 더하지 말고 고른 항목 안에서 골라 쓰세요.", "AI advice is a reference. Don't add experiences you don't have; choose from the items you picked.")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => (existing ? setApplying(true) : apply())} className="h-10 rounded-full bg-ink px-5 font-semibold text-white">
                {existing ? t("공고별 이력서에 이 순서 적용", "Apply this order to the résumé for this posting") : t("이 순서로 공고별 이력서 만들기", "Build this posting's résumé in this order")}
              </button>
            </div>
            {applyError ? <p role="alert" className="text-over">{applyError}</p> : null}
          </div>
        ) : null}
      </div>

      {asking ? (
        <ConfirmationDialog
          title={t("AI로 추천을 받을까요?", "Get an AI recommendation?")}
          description={dialogDescription}
          confirmLabel={t("동의하고 추천 받기", "Agree and get advice")}
          onConfirm={ask}
          onDismiss={() => setAsking(false)}
        />
      ) : null}
      {applying ? (
        <ConfirmationDialog
          title={t("추천 순서를 공고별 이력서에 적용할까요?", "Apply the advice order to the résumé for this posting?")}
          description={t("추천된 항목이 앞으로 오고, 나머지는 뒤에 그대로 남아요. 문구는 바뀌지 않아요.", "Recommended items move to the front and the rest stay after them. Wording is unchanged.")}
          confirmLabel={t("적용", "Apply")}
          onConfirm={apply}
          onDismiss={() => setApplying(false)}
        />
      ) : null}
    </div>
  );
}
