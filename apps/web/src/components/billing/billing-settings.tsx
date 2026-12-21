"use client";

import { CreditCard, Gauge, ReceiptText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { ApiError } from "@/lib/api";
import {
  CATALOG, billingApi, fakePaymentKey, formatDay, loadTossPayments, normalizeInvite, planOf, refreshPlan, returnUrl, setPlan, won,
  type PaymentRecord, type PlanStatus, type RefundQuote,
} from "@/lib/billing";
import { Alert } from "@/components/ui-feedback";
import { Button } from "@/components/ui";
import { issueCopy } from "./payment-issue";
import { useBillingConfig, usePlan } from "./plan-cards";
import { useQuery } from "./checkout";
import { InviteSection, useReferral } from "./referral";

type T = ReturnType<typeof useCopy>;

export function PlanBadge({ plan, trial }: { plan: PlanStatus["plan"]; trial?: boolean }) {
  const t = useCopy();
  return <span className="plan-badge" data-plan={plan}>{planOf(plan).name}{trial ? t(" 체험", " trial") : ""}</span>;
}

function Meter({ label, used, limit, note, t }: { label: string; used: number; limit: number; note?: string; t: T }) {
  const ratio = limit > 0 ? Math.min(1, used / limit) : 0;
  return (
    <div className="usage-meter">
      <header><strong>{label}</strong><span>{limit > 0 ? `${used} / ${limit}` : t(`${used}회`, `${used}`)}</span></header>
      {limit > 0 && (
        <div className="usage-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}
          data-full={used >= limit || undefined} style={{ ["--fill" as string]: `${Math.round(ratio * 100)}%` }}><span /></div>
      )}
      {note && <small>{note}</small>}
    </div>
  );
}

function statusLine(me: PlanStatus, t: T, inviteOpen: boolean): string {
  if (me.status === "trial") return t(`체험 중이에요. ${formatDay(me.period_end)}에 끝나고 자동으로 결제되지 않아요.`,
    `On trial until ${formatDay(me.period_end, true)}. It won't turn into a charge.`);
  if (me.status === "past_due") return t("자동 결제에 실패해 다시 시도하고 있어요. 그동안은 지금 등급을 그대로 써요.",
    "Your automatic payment failed and we're retrying. Your plan stays on meanwhile.");
  if (me.status === "active") {
    if (me.next_payment) return t(`${formatDay(me.next_payment.at)}에 ${won(me.next_payment.amount)}이 자동 결제돼요.`,
      `${won(me.next_payment.amount, true)} renews on ${formatDay(me.next_payment.at, true)}.`);
    return t(`${formatDay(me.period_end)}까지 이용하고 Free로 돌아가요.`, `Runs until ${formatDay(me.period_end, true)}, then returns to Free.`);
  }
  if (inviteOpen && me.trial_used) {
    return t(`체험이 끝나 무료로 쓰는 중이에요. 친구를 초대하면 Frontier를 ${CATALOG.referral.days}일 더 쓸 수 있어요.`,
      `Your trial has ended and you're on Free. Invite a friend to get ${CATALOG.referral.days} more days of Frontier.`);
  }
  return t("무료로 쓰는 중이에요. AI를 더 쓰려면 Lite나 Frontier로 바꾸세요.", "You're on Free. Upgrade to Lite or Frontier for more AI.");
}

const STATE_LABEL: Record<PlanStatus["status"], [string, string]> = {
  free: ["무료", "Free"],
  active: ["이용 중", "Active"],
  past_due: ["결제 재시도 중", "Retrying payment"],
  trial: ["체험 중", "Trial"],
};

const STATUS: Record<string, [string, string]> = {
  done: ["결제 완료", "Paid"],
  failed: ["실패", "Failed"],
  canceled: ["환불됨", "Refunded"],
  partial_canceled: ["부분 환불", "Partly refunded"],
};
const KIND: Record<string, [string, string]> = {
  one_time: ["한 번 결제", "One-time"],
  billing_first: ["자동 갱신 시작", "Auto-renew start"],
  renewal: ["자동 갱신", "Renewal"],
};

export function BillingSettings() {
  const t = useCopy();
  const english = t("ko", "en") === "en";
  const query = useQuery();
  const config = useBillingConfig();
  const { session, state, me } = usePlan();
  const [payments, setPayments] = useState<PaymentRecord[] | null>(null);
  const [quote, setQuote] = useState<RefundQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [refunding, setRefunding] = useState(false);
  const [turningOff, setTurningOff] = useState(false);
  const authenticated = session.status === "authenticated";

  const loadDetails = useCallback(() => Promise.all([billingApi.payments(), billingApi.refundQuote()]).then(
    ([list, refund]) => { setPayments(list); setQuote(refund); },
    () => setPayments([]),
  ), []);
  const userId = authenticated ? String(session.user.id) : null;
  const { referral, update: setReferral } = useReferral(userId);
  const invitePrefill = normalizeInvite(query?.get("invite"));
  useEffect(() => {
    if (!userId) return;
    void refreshPlan(userId);
    void loadDetails();
  }, [userId, loadDetails]);
  const startedTrial = query?.get("started") === "trial";

  async function setAuto(enabled: boolean) {
    setBusy(true); setNotice("");
    try {
      setPlan(await billingApi.setAutoRenew(enabled));
      setNotice(enabled ? t("자동 갱신을 켰어요.", "Auto-renewal is on.") : t("자동 갱신을 껐어요. 기간이 끝나면 Free로 돌아가요.", "Auto-renewal is off. You'll return to Free when the period ends."));
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.detail : t("바꾸지 못했어요.", "Couldn't change it."));
    } finally { setBusy(false); setTurningOff(false); }
  }

  async function changeCard() {
    setBusy(true); setNotice("");
    try {
      const { customer_key: customerKey } = await billingApi.startCardChange();
      if (config?.provider === "toss") {
        const TossPayments = await loadTossPayments();
        await TossPayments(config.client_keys.billing).payment({ customerKey })
          .requestBillingAuth({ method: "CARD", successUrl: returnUrl("/checkout/success", { mode: "card" }), failUrl: returnUrl("/checkout/fail", { mode: "card" }) });
        return;
      }
      window.location.assign(returnUrl("/checkout/success", { mode: "card", customerKey, authKey: "fake-auth-" + fakePaymentKey("card").slice(10) }));
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.detail : t("카드를 바꾸지 못했어요.", "Couldn't change the card."));
    } finally { setBusy(false); }
  }

  async function removeCard() {
    setBusy(true); setNotice("");
    try {
      setPlan(await billingApi.removeCard());
      setNotice(t("카드를 삭제하고 자동 갱신을 껐어요. 이용 기간은 끝까지 쓸 수 있어요.", "Card removed and auto-renewal turned off. Your plan runs to the end of the period."));
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.detail : t("카드를 삭제하지 못했어요.", "Couldn't remove the card."));
    } finally { setBusy(false); }
  }

  async function refund() {
    try {
      const result = await billingApi.refund();
      setPlan(result.me);
      setNotice(t(`${won(result.refund.amount)}을 환불했어요. 카드사에 따라 3~7영업일 걸릴 수 있어요.`,
        `Refunded ${won(result.refund.amount, true)}. It may take 3–7 business days to appear.`));
      setRefunding(false);
      await loadDetails();
    } catch (cause) {
      throw cause instanceof ApiError ? new Error(cause.detail) : cause;
    }
  }

  const heading = (
    <header className="work-heading"><div><h1>{t("구독·사용량", "Plan & usage")}</h1>
      <p>{t("지금 등급과 AI 사용량, 결제 내역을 확인하고 자동 갱신과 환불을 관리해요.", "See your plan, AI usage and payments; manage auto-renewal and refunds.")}</p></div></header>
  );

  if (session.status === "loading") return <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}<p role="status">{t("불러오는 중…", "Loading…")}</p></div>;
  if (!authenticated) {
    return (
      <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}
        <section className="settings-group"><div className="settings-list">
          <div className="billing-plan"><div><h3>Free <PlanBadge plan="free" /></h3>
            <p>{t("로그인하지 않으면 Free로 써요. 로그인하면 등급과 사용량을 계정에서 관리해요.", "Without an account you're on Free. Sign in to manage your plan and usage.")}</p></div>
            <div className="billing-plan-actions">
              <Link href="/auth/login?next=/settings/billing" className="action-solid">{t("로그인", "Sign in")}</Link>
              <Link href="/pricing" className="auth-secondary">{t("요금제 보기", "View pricing")}</Link>
            </div></div>
        </div></section>
      </div>
    );
  }
  if (state.status === "unavailable") {
    return <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}
      <p className="billing-note">{t("서버에 연결하지 못해 구독 정보를 불러오지 못했어요. 잠시 후 다시 열어 주세요.", "Couldn't reach the server to load your plan. Try again shortly.")}</p></div>;
  }
  if (!me) return <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}<p role="status">{t("불러오는 중…", "Loading…")}</p></div>;

  const plan = planOf(me.plan);
  const paid = me.status === "active" || me.status === "past_due";
  const trialOpen = Boolean(config?.trial_available) && me.plan === "free" && !me.trial_used;
  const inviteOpen = Boolean(referral?.available);
  const usage = me.usage;

  return (
    <div className="workspace-page settings-page billing-page" lang={t("ko", "en")}>
      {heading}
      {(notice || startedTrial) && <p className="billing-note" role="status">{notice || t("체험을 시작했어요.", "Your trial has started.")}</p>}

      {me.payment_issue && (() => {
        const copy = issueCopy(me.payment_issue, t);
        return (
          <Alert tone={copy.tone} title={copy.title}
            action={<Button variant="primary" size="sm" disabled={busy} onClick={() => void changeCard()}>{copy.cta}</Button>}>
            {copy.body}
          </Alert>
        );
      })()}

      <section className="settings-group"><h2>{t("지금 등급", "Current plan")}</h2><div className="settings-list">
        <div className="billing-plan">
          <div>
            <h3>{plan.name}<span className="plan-badge" data-plan={me.plan}>{t(...STATE_LABEL[me.status])}</span></h3>
            <p>{statusLine(me, t, inviteOpen)}</p>
          </div>
          <div className="billing-plan-actions">
            <Link href="/pricing" className={me.plan === "free" ? "action-solid" : "auth-secondary"}>{me.plan === "free" ? t("요금제 보기", "See plans") : t("요금제 비교", "Compare plans")}</Link>
            {trialOpen && <Link href="/checkout?plan=frontier&mode=trial" className="auth-secondary">{t(`Frontier ${CATALOG.trial.days}일 체험`, `Try Frontier for ${CATALOG.trial.days} days`)}</Link>}
            {inviteOpen && me.status === "free" && me.trial_used && (
              <a href="#invite" className="auth-secondary">{t(`친구 초대하고 ${CATALOG.referral.days}일 더`, `Invite a friend for ${CATALOG.referral.days} more days`)}</a>
            )}
          </div>
        </div>
        {paid && (
          <div className="setting-row" id="card">
            <div className="account-identity"><CreditCard size={20} aria-hidden="true" />
              <div><strong>{t("자동 갱신", "Auto-renewal")}</strong>
                <p>{me.card ? t(`${me.card.company} ${me.card.number} 카드로 결제해요.`, `Charges ${me.card.company} ${me.card.number}.`)
                  : t("등록한 카드가 없어요. 결제 화면에서 ‘자동 갱신’을 고르면 카드를 등록해요.", "No card on file. Choose auto-renew at checkout to add one.")}</p>
                {me.card && <p className="billing-note">{t("카드 번호는 토스페이먼츠에만 있고, intro에는 카드사·가린 번호와 결제용 키만 암호화해 보관해요. 카드를 삭제하면 이 키를 지우고 자동 결제를 멈춰요.", "Card numbers stay with Toss Payments; intro keeps only the issuer, the masked number and a payment key, encrypted. Removing the card deletes the key and stops automatic payments.")}</p>}
                {me.card && (
                  <p style={{ display: "flex", gap: ".9rem", marginTop: ".4rem" }}>
                    <button type="button" className="text-action" disabled={busy} onClick={() => void changeCard()}>{t("카드 바꾸기", "Change card")}</button>
                    <button type="button" className="text-action" disabled={busy} onClick={() => void removeCard()}>{t("카드 삭제", "Remove card")}</button>
                  </p>
                )}</div></div>
            <label className="switch" aria-label={t("자동 갱신", "Auto-renewal")}>
              <input type="checkbox" role="switch" checked={me.auto_renew} disabled={busy || !me.card}
                onChange={event => { if (event.target.checked) void setAuto(true); else setTurningOff(true); }} />
              <span />
            </label>
          </div>
        )}
      </div></section>

      <section className="settings-group"><h2>{t("AI 사용량", "AI usage")}</h2><div className="settings-list">
        <Meter t={t} label={t("오늘", "Today")} used={usage.today} limit={me.enforced ? usage.daily_limit : 0}
          note={t("한국 시간 자정에 다시 채워져요. 실패한 요청은 세지 않아요.", "Resets at midnight KST. Failed requests don't count.")} />
        {usage.hourly_limit > 0 && <Meter t={t} label={t("최근 1시간", "Last hour")} used={usage.hour} limit={me.enforced ? usage.hourly_limit : 0} />}
        {usage.frontier_limit > 0 && (
          <Meter t={t} label={t("최상위 모델 작업", "Top-tier tasks")} used={usage.frontier_used} limit={usage.frontier_limit}
            note={t("초안·피드백에 먼저 쓰고, 다 쓰면 고급 모델로 이어서 작성해요.", "Used for drafts and feedback first; after that we continue on the advanced model.")} />
        )}
        <Meter t={t} label={t("이번 달", "This month")} used={usage.month} limit={0} />
        {!me.enforced && (
          <div className="usage-meter"><small>{t("결제를 열기 전이라 지금은 등급 한도 없이 써요(시간당 안전 한도만 적용).", "Payments aren't open yet, so no plan limits apply for now (only an hourly safety cap).")}</small></div>
        )}
      </div></section>

      {referral?.available && <InviteSection referral={referral} prefill={invitePrefill} trialOpen={trialOpen} onChange={setReferral} />}

      {(config?.identity_required || me.identity.verified) && (
        <section className="settings-group"><h2>{t("본인확인", "Verification")}</h2><div className="settings-list">
          <div className="setting-row"><div className="account-identity"><ShieldCheck size={20} aria-hidden="true" />
            <div><strong>{me.identity.verified ? t("확인 완료", "Verified") : t("아직 안 했어요", "Not yet")}</strong>
              <p>{me.identity.verified
                ? t(`${formatDay(me.identity.verified_at)}에 휴대폰으로 확인했어요. 이름·번호는 저장하지 않았어요.`, `Verified by phone on ${formatDay(me.identity.verified_at, true)}. We didn't keep your name or number.`)
                : t("처음 결제하거나 체험을 시작할 때 한 번 해요.", "You'll do this once, before your first payment or trial.")}</p></div></div></div>
        </div></section>
      )}

      <section className="settings-group"><h2>{t("결제 내역", "Payments")}</h2><div className="settings-list">
        {payments === null ? <div className="setting-row"><p role="status">{t("불러오는 중…", "Loading…")}</p></div>
          : payments.length === 0 ? <div className="setting-row"><div className="account-identity"><ReceiptText size={20} aria-hidden="true" /><p>{t("아직 결제 내역이 없어요.", "No payments yet.")}</p></div></div>
            : (
              <div className="payment-scroll"><table className="payment-table">
                <thead><tr><th scope="col">{t("날짜", "Date")}</th><th scope="col">{t("내용", "Item")}</th><th scope="col">{t("수단", "Method")}</th><th scope="col">{t("금액", "Amount")}</th><th scope="col">{t("상태", "Status")}</th><th scope="col"><span className="sr-only">{t("영수증", "Receipt")}</span></th></tr></thead>
                <tbody>{payments.map(p => (
                  <tr key={p.order_id}>
                    <td>{formatDay(p.approved_at ?? p.created_at, english)}</td>
                    <td>{planOf(p.plan).name} {p.period === "month" ? t("1개월", "1 mo") : t("3개월", "3 mo")} · {t(...(KIND[p.kind] ?? [p.kind, p.kind]))}</td>
                    <td>{p.easy_pay_provider || p.method || "—"}</td>
                    <td>{won(p.amount, english)}{p.refunded_amount > 0 && <small> ({t("환불", "refunded")} {won(p.refunded_amount, english)})</small>}</td>
                    <td><span className="payment-status" data-status={p.status}>{t(...(STATUS[p.status] ?? [p.status, p.status]))}</span></td>
                    <td>{p.receipt_url && <a className="text-action" href={p.receipt_url} target="_blank" rel="noopener noreferrer">{t("영수증", "Receipt")}</a>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
      </div></section>

      {paid && quote && quote.reason !== "no_payment" && (
        <section className="settings-group"><h2>{t("환불", "Refund")}</h2>
          <div className="danger-zone">
            <p>{quote.amount > 0 ? t(`지금 해지하면 ${won(quote.amount)}을 돌려드려요. `, `Cancel now to get ${won(quote.amount, true)} back. `) : ""}{quote.message}</p>
            {quote.amount > 0 && <button type="button" className="danger-action" onClick={() => setRefunding(true)} disabled={busy}><Gauge size={17} aria-hidden="true" />{t("환불하고 해지", "Refund and cancel")}</button>}
          </div>
        </section>
      )}

      {refunding && quote && (
        <ConfirmationDialog destructive title={t("환불하고 해지할까요?", "Refund and cancel?")}
          description={t(`${won(quote.amount)}을 원래 결제 수단으로 돌려드리고, 지금 바로 Free로 바뀌어요.`, `We'll refund ${won(quote.amount, true)} to your original payment method and switch you to Free now.`)}
          confirmLabel={t("환불하고 해지", "Refund and cancel")}
          failureMessage={t("환불하지 못했어요. 잠시 후 다시 시도하세요.", "Couldn't refund. Try again shortly.")}
          onConfirm={refund} onDismiss={() => setRefunding(false)} />
      )}
      {turningOff && (
        <ConfirmationDialog title={t("자동 갱신을 끌까요?", "Turn off auto-renewal?")}
          description={t(`${formatDay(me.period_end)}까지는 지금처럼 쓰고, 그 뒤에는 결제하지 않고 Free로 돌아가요.`, `You keep your plan until ${formatDay(me.period_end, true)}; after that you return to Free with no charge.`)}
          confirmLabel={t("자동 갱신 끄기", "Turn off")}
          onConfirm={() => setAuto(false)} onDismiss={() => setTurningOff(false)} />
      )}
    </div>
  );
}
