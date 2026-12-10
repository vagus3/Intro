"use client";

import { ArrowLeft, Check, CircleCheck, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useSession } from "@/components/auth/use-session";
import { useCopy } from "@/components/display-preferences";
import { Wordmark } from "@/components/wordmark";
import { ApiError } from "@/lib/api";
import {
  CATALOG, billingApi, fakePaymentKey, isPaidPlan, isPeriod, loadTossPayments, planOf, refreshPlan, returnUrl, setPlan,
  won, type PaidPlanId, type PeriodId,
} from "@/lib/billing";
import { useBillingConfig, usePlan } from "./plan-cards";
import { useReferral } from "./referral";

/** 주소의 쿼리(브라우저에서만). 정적 내보내기에서도 Suspense 없이 읽는다. */
export function useQuery(): URLSearchParams | null {
  const search = useSyncExternalStore(() => () => {}, () => window.location.search, () => null);
  return useMemo(() => (search === null ? null : new URLSearchParams(search)), [search]);
}

type Mode = "one" | "auto";
type Order = { order_id: string; order_name: string; amount: number; customer_key: string };

const FAKE_METHODS = [
  ["card", "카드", "Card"],
  ["tosspay", "토스페이", "Toss Pay"],
  ["naverpay", "네이버페이", "Naver Pay"],
  ["kakaopay", "카카오페이", "Kakao Pay"],
  ["payco", "페이코", "PAYCO"],
] as const;

export function CheckoutTop() {
  const t = useCopy();
  return (
    <header className="checkout-top">
      <Link href="/" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={22} /></Link>
      <Link href="/pricing" className="text-action"><ArrowLeft size={16} aria-hidden="true" />{t("요금제로", "Back to pricing")}</Link>
    </header>
  );
}

function message(cause: unknown, t: ReturnType<typeof useCopy>): string {
  if (cause instanceof ApiError) {
    if (cause.status === 401 && cause.detail !== "reauthentication_required") return t("로그인이 필요해요.", "Please sign in.");
    if (cause.detail && cause.detail.length < 200) return cause.detail;
  }
  if (cause instanceof Error && cause.message.startsWith("toss_sdk")) {
    return t("결제창을 불러오지 못했어요. 네트워크를 확인하고 다시 시도하세요.", "Couldn't load the payment window. Check your connection and try again.");
  }
  return t("요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.", "Something went wrong. Try again shortly.");
}

export function Checkout() {
  const t = useCopy();
  const english = t("ko", "en") === "en";
  const router = useRouter();
  const query = useQuery();
  const session = useSession();
  const config = useBillingConfig();
  const { me } = usePlan();

  const trial = query?.get("mode") === "trial";
  // 체험 전에 친구 초대로 받은 날은 체험에 더해진다(최상위 작업도 7일마다 10회씩).
  const { referral } = useReferral(trial && session.status === "authenticated" ? String(session.user.id) : null);
  const bonusDays = trial ? referral?.bonus_days ?? 0 : 0;
  const trialDays = CATALOG.trial.days + bonusDays;
  const trialTasks = CATALOG.trial.frontier * Math.max(1, Math.round(trialDays / CATALOG.trial.days));
  const planId: PaidPlanId = trial ? "frontier" : isPaidPlan(query?.get("plan")) ? (query!.get("plan") as PaidPlanId) : "lite";
  const [periodChoice, setPeriodChoice] = useState<PeriodId | null>(null);
  const [modeChoice, setModeChoice] = useState<Mode | null>(null);
  const period: PeriodId = periodChoice ?? (isPeriod(query?.get("period")) ? (query!.get("period") as PeriodId) : "month");
  const mode: Mode = modeChoice ?? (query?.get("mode") === "auto" ? "auto" : "one");
  const plan = planOf(planId);
  const amount = plan.price[period];

  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [identityTx, setIdentityTx] = useState<{ tx_id: string; auth_url: string; provider: string } | null>(null);
  const [verifiedNow, setVerifiedNow] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [fakeAuto, setFakeAuto] = useState<string | null>(null);
  const [fakeMethod, setFakeMethod] = useState("card");
  const [tossWidgets, setTossWidgets] = useState<null | { requestPayment: (o: { orderId: string; orderName: string; successUrl: string; failUrl: string }) => Promise<void> }>(null);

  const verified = verifiedNow || Boolean(me?.identity.verified);
  const identityNeeded = Boolean(config?.identity_required) && !verified;
  const minor = me?.identity.adult === false;
  const back = { plan: planId, period };

  /** 기간·방식을 바꾸면 금액이 달라지므로 만든 주문과 결제창을 버린다. */
  function resetPayment() { setOrder(null); setTossWidgets(null); setFakeAuto(null); setError(""); }
  function choosePeriod(value: PeriodId) { setPeriodChoice(value); resetPayment(); }
  function chooseMode(value: Mode) { setModeChoice(value); resetPayment(); }

  // 토스 결제위젯: 주문을 만든 뒤 결제 수단·약관을 그린다.
  useEffect(() => {
    if (!order || config?.provider !== "toss") return;
    let cancelled = false;
    (async () => {
      try {
        const TossPayments = await loadTossPayments();
        const widgets = TossPayments(config.client_keys.payment).widgets({ customerKey: order.customer_key });
        await widgets.setAmount({ currency: "KRW", value: order.amount });
        await Promise.all([
          widgets.renderPaymentMethods({ selector: "#payment-method", variantKey: "DEFAULT" }),
          widgets.renderAgreement({ selector: "#agreement", variantKey: "AGREEMENT" }),
        ]);
        if (!cancelled) setTossWidgets(widgets);
      } catch (cause) {
        if (!cancelled) setError(message(cause, t));
      }
    })();
    return () => { cancelled = true; };
  }, [order, config, t]);

  async function verifyIdentity(adult = true) {
    if (!identityTx) return;
    setBusy(true); setError("");
    try {
      const txId = identityTx.provider === "fake" && !adult ? identityTx.tx_id + "-minor" : identityTx.tx_id;
      await billingApi.completeIdentity(txId);
      setVerifiedNow(true); setIdentityTx(null);
      await refreshPlan();
    } catch (cause) {
      setError(message(cause, t));
      await refreshPlan();
    } finally { setBusy(false); }
  }

  async function startIdentity() {
    setBusy(true); setError("");
    try {
      const started = await billingApi.startIdentity();
      setIdentityTx(started);
      if (started.auth_url) window.open(started.auth_url, "_blank", "noopener");
    } catch (cause) { setError(message(cause, t)); }
    finally { setBusy(false); }
  }

  async function pay() {
    setBusy(true); setError("");
    try {
      if (trial) {
        setPlan(await billingApi.startTrial());
        router.push("/settings/billing?started=trial");
        return;
      }
      if (mode === "one") {
        const created = await billingApi.createOrder(planId, period);
        setOrder(created);
        return;
      }
      const auto = await billingApi.startAuto(planId, period);
      const successUrl = returnUrl("/checkout/success", { mode: "auto", plan: planId, period });
      const failUrl = returnUrl("/checkout/fail", { mode: "auto", ...back });
      if (config?.provider === "toss") {
        const TossPayments = await loadTossPayments();
        await TossPayments(config.client_keys.billing).payment({ customerKey: auto.customer_key })
          .requestBillingAuth({ method: "CARD", successUrl, failUrl });
        return;
      }
      setFakeAuto(auto.customer_key);
    } catch (cause) {
      setError(message(cause, t));
      if (cause instanceof ApiError && ["identity_required", "minor"].includes(cause.code)) await refreshPlan();
    } finally { setBusy(false); }
  }

  async function requestTossPayment() {
    if (!order || !tossWidgets) return;
    setBusy(true); setError("");
    try {
      await tossWidgets.requestPayment({
        orderId: order.order_id,
        orderName: order.order_name,
        successUrl: returnUrl("/checkout/success", { plan: planId, period }),
        failUrl: returnUrl("/checkout/fail", back),
      });
    } catch (cause) { setError(message(cause, t)); }
    finally { setBusy(false); }
  }

  /** 개발용 가짜 결제창: 토스가 돌려주는 것과 같은 값으로 결과 화면에 간다. */
  function finishFake(success: boolean) {
    if (!success) {
      window.location.assign(returnUrl("/checkout/fail", { code: "PAY_PROCESS_CANCELED", message: t("결제를 취소했어요.", "You cancelled the payment."), ...back, ...(fakeAuto ? { mode: "auto" } : {}) }));
      return;
    }
    if (fakeAuto) {
      window.location.assign(returnUrl("/checkout/success", { mode: "auto", plan: planId, period, customerKey: fakeAuto, authKey: "fake-auth-" + fakePaymentKey("card").slice(10) }));
      return;
    }
    if (!order) return;
    window.location.assign(returnUrl("/checkout/success", {
      plan: planId, period, paymentKey: fakePaymentKey(fakeMethod), orderId: order.order_id, amount: String(order.amount), paymentType: "NORMAL",
    }));
  }

  const heading = trial ? t(`${plan.name} ${trialDays}일 체험`, `${plan.name} ${trialDays}-day trial`) : t(`${plan.name} 결제`, `Checkout: ${plan.name}`);

  if (session.status === "loading" || !query) return <main className="checkout-main"><p role="status">{t("불러오는 중…", "Loading…")}</p></main>;
  if (session.status !== "authenticated") {
    const next = "/checkout" + window.location.search;
    return (
      <main className="checkout-main">
        <section className="checkout-panel">
          <h1>{heading}</h1>
          <p>{t("결제하려면 먼저 로그인하세요. 결제 내역과 이용 기간이 계정에 저장돼요.", "Sign in first. Your plan and payments are saved to your account.")}</p>
          <div className="checkout-actions">
            <Link href={"/auth/login?next=" + encodeURIComponent(next)} className="action-solid">{t("로그인", "Sign in")}</Link>
            <Link href={"/auth/signup?next=" + encodeURIComponent(next)} className="text-action">{t("회원가입", "Create an account")}</Link>
          </div>
        </section>
      </main>
    );
  }
  if (!config) return <main className="checkout-main"><p role="status">{t("결제 정보를 불러오는 중…", "Loading payment details…")}</p></main>;
  if (!config.enabled || (trial && !config.trial_available)) {
    return (
      <main className="checkout-main">
        <section className="checkout-panel">
          <h1>{heading}</h1>
          <p>{t("결제를 준비하고 있어요. 지금은 모든 기능을 무료로 쓸 수 있어요.", "Payments are coming soon. Everything is free for now.")}</p>
          <div className="checkout-actions"><Link href="/pricing" className="auth-secondary">{t("요금제 보기", "View pricing")}</Link></div>
        </section>
      </main>
    );
  }

  const stepPlan = trial ? null : (
    <section className="checkout-step" data-done>
      <h2><span>1</span>{t("결제 방식", "How to pay")}</h2>
      <div className="mode-options" role="radiogroup" aria-label={t("결제 방식", "How to pay")}>
        <label className="mode-option"><input type="radio" name="mode" checked={mode === "one"} onChange={() => chooseMode("one")} />
          <span><strong>{t("한 번 결제", "One-time")}</strong><small>{t("카드·간편결제. 기간이 끝나면 Free로 돌아가요.", "Card or easy pay. Returns to Free when it ends.")}</small></span></label>
        <label className="mode-option"><input type="radio" name="mode" checked={mode === "auto"} onChange={() => chooseMode("auto")} />
          <span><strong>{t("자동 갱신", "Auto-renew")}</strong><small>{t("카드 등록. 결제 7일 전에 알려 드리고 언제든 끌 수 있어요.", "Card on file. We email you 7 days before; turn off anytime.")}</small></span></label>
      </div>
      <div className="mode-options" role="radiogroup" aria-label={t("기간", "Period")} style={{ marginTop: ".65rem" }}>
        {(["month", "quarter"] as const).map(value => (
          <label key={value} className="mode-option"><input type="radio" name="period" checked={period === value} onChange={() => choosePeriod(value)} />
            <span><strong>{value === "month" ? t("1개월", "1 month") : t("3개월", "3 months")} · {won(plan.price[value], english)}</strong>
              <small>{value === "month" ? t("매달 새로 결제", "Billed monthly") : t("월 정가보다 싸요", "Cheaper than monthly")}</small></span></label>
        ))}
      </div>
    </section>
  );

  const stepIdentity = !config.identity_required ? null : (
    <section className="checkout-step" data-done={verified || undefined}>
      <h2><span>{trial ? 1 : 2}</span>{t("휴대폰 본인확인", "Phone verification")}</h2>
      {verified ? (
        <p className="checkout-ok"><CircleCheck size={17} aria-hidden="true" />{t("본인확인을 마쳤어요.", "You're verified.")}</p>
      ) : minor ? (
        <p>{t(`만 ${CATALOG.minimum_age}세 미만은 결제할 수 없어요. 무료 기능은 그대로 쓸 수 있어요.`, `You must be ${CATALOG.minimum_age} or older to pay. Free features stay available.`)}</p>
      ) : (
        <>
          <p>{t("처음 결제할 때 한 번만 해요. 이름과 번호는 인증창에만 입력하고 intro는 저장하지 않아요.", "Only once, before your first payment. Your name and number go into the verification window only.")}</p>
          {!identityTx ? (
            <div className="checkout-actions"><button type="button" className="auth-secondary" onClick={startIdentity} disabled={busy}>
              <ShieldCheck size={17} aria-hidden="true" />{t("본인확인 하기", "Verify my phone")}</button></div>
          ) : identityTx.provider === "fake" ? (
            <div className="fake-pay">
              <p>{t("개발용 가짜 본인확인이에요. 실제 인증은 하지 않아요.", "Development-only fake verification. Nothing is checked.")}</p>
              <div className="checkout-actions">
                <button type="button" className="action-solid" onClick={() => verifyIdentity(true)} disabled={busy}>{t("성인으로 확인", "Verify as adult")}</button>
                <button type="button" className="auth-secondary" onClick={() => verifyIdentity(false)} disabled={busy}>{t("미성년자로 확인", "Verify as minor")}</button>
              </div>
            </div>
          ) : (
            <div className="checkout-actions">
              <button type="button" className="action-solid" onClick={() => verifyIdentity(true)} disabled={busy}>{t("인증을 마쳤어요", "I've finished")}</button>
              <a className="text-action" href={identityTx.auth_url} target="_blank" rel="noopener">{t("인증창 다시 열기", "Open the window again")}</a>
            </div>
          )}
        </>
      )}
    </section>
  );

  const ready = !identityNeeded && !minor;
  const consent = trial
    ? t(`${trialDays}일 뒤 Free로 돌아가고 자동으로 결제되지 않는다는 것을 확인했어요.`, `I understand the trial ends after ${trialDays} days and never charges me.`)
    : mode === "auto"
      ? t(`${period === "month" ? "매달" : "3개월마다"} ${won(amount)}이 등록한 카드로 자동 결제되는 데 동의해요. 결제 7일 전에 메일로 알려 주고, 설정 › 구독·사용량에서 언제든 끌 수 있어요.`,
        `I agree to be charged ${won(amount, true)} ${period === "month" ? "every month" : "every 3 months"} on my card. You'll email me 7 days before, and I can turn it off anytime.`)
      : t("주문 내용과 환불 규정(결제 후 7일 안, 유료 AI를 쓰지 않았으면 전액 환불)을 확인했어요.", "I've checked the order and the refund policy (full refund within 7 days if paid AI unused).");

  return (
    <main className="checkout-main">
      <section className="checkout-panel" aria-labelledby="checkout-title">
        <h1 id="checkout-title">{heading}</h1>
        <p>{trial ? t(`카드 등록 없이 Frontier를 써 보세요. 최상위 작업 ${trialTasks}회가 들어 있어요.`, `Try Frontier without a card, with ${trialTasks} top-tier tasks included.`)
          : t("결제는 토스페이먼츠 결제창에서 해요. 카드 번호는 intro 서버로 오지 않아요.", "You'll pay in the Toss Payments window. Card numbers never reach intro's servers.")}</p>
        {trial && bonusDays > 0 && (
          <p className="billing-note" style={{ marginTop: ".9rem" }}>{t(`친구 초대로 받은 ${bonusDays}일이 더해져 ${trialDays}일 동안 써요.`, `The ${bonusDays} days you earned by inviting friends are added: ${trialDays} days in all.`)}</p>
        )}
        {trial && referral?.redeemed?.status === "pending" && (
          <p className="billing-note" style={{ marginTop: ".9rem" }}>{t(`초대받아 가입했어요. 본인확인을 마치면 초대한 친구도 ${referral.reward_days}일을 받아요.`, `You joined with an invite. Once you verify, your friend gets ${referral.reward_days} days too.`)}</p>
        )}
        {me && me.plan !== "free" && !trial && (
          <p className="billing-note" style={{ marginTop: ".9rem" }}>{t(`지금 ${me.plan_name}을(를) 이용 중이에요. 같은 등급이면 기간이 이어지고, 다른 등급은 지금 기간이 끝나거나 환불한 뒤 바꿀 수 있어요.`,
            `You're on ${me.plan_name}. Buying the same plan extends it; to switch plans, wait for the period to end or get a refund first.`)}</p>
        )}
        {stepPlan}
        {stepIdentity}
        <section className="checkout-step">
          <h2><span>{(trial ? 1 : 2) + (config.identity_required ? 1 : 0)}</span>{trial ? t("체험 시작", "Start the trial") : t("동의하고 결제", "Agree and pay")}</h2>
          <label className="auth-agree"><input type="checkbox" checked={agree} onChange={event => setAgree(event.target.checked)} disabled={!ready} /><span>{consent}</span></label>
          {!order && !fakeAuto && (
            <div className="checkout-actions">
              <button type="button" className="action-solid" onClick={pay} disabled={!ready || !agree || busy}>
                {busy ? t("처리 중…", "Working…") : trial ? t("체험 시작하기", "Start trial") : mode === "auto" ? t("카드 등록하고 결제", "Add card and pay") : t("결제 수단 고르기", "Choose a payment method")}
              </button>
            </div>
          )}
          {order && config.provider === "toss" && (
            <>
              <div id="payment-method" />
              <div id="agreement" />
              <div className="checkout-actions">
                <button type="button" className="action-solid" onClick={requestTossPayment} disabled={!tossWidgets || busy}>{t(`${won(order.amount)} 결제하기`, `Pay ${won(order.amount, true)}`)}</button>
              </div>
            </>
          )}
          {(order || fakeAuto) && config.provider === "fake" && (
            <div className="fake-pay" role="group" aria-label={t("테스트 결제창", "Test payment window")}>
              <p>{t("개발용 테스트 결제창이에요. 실제로 돈이 나가지 않아요.", "Development-only test payment window. No money moves.")}</p>
              {!fakeAuto && (
                <div className="fake-methods">
                  {FAKE_METHODS.map(([value, ko, en]) => (
                    <label key={value}><input type="radio" name="fake-method" checked={fakeMethod === value} onChange={() => setFakeMethod(value)} />{t(ko, en)}</label>
                  ))}
                </div>
              )}
              <div className="checkout-actions">
                <button type="button" className="action-solid" onClick={() => finishFake(true)}>{fakeAuto ? t("카드 등록 성공", "Card added") : t(`${won(order!.amount)} 결제 성공`, `Pay ${won(order!.amount, true)}`)}</button>
                <button type="button" className="auth-secondary" onClick={() => finishFake(false)}>{t("결제 취소", "Cancel")}</button>
              </div>
            </div>
          )}
          {error && <p className="checkout-error" role="alert">{error}</p>}
        </section>
      </section>

      <aside className="checkout-summary" aria-label={t("주문 요약", "Order summary")}>
        <h2>{t("주문 요약", "Order summary")}</h2>
        <dl>
          <dt>{t("요금제", "Plan")}</dt><dd>{plan.name}</dd>
          <dt>{t("기간", "Period")}</dt><dd>{trial ? t(`${trialDays}일`, `${trialDays} days`) : period === "month" ? t("1개월", "1 month") : t("3개월", "3 months")}</dd>
          <dt>{t("방식", "Type")}</dt><dd>{trial ? t("무료 체험", "Free trial") : mode === "auto" ? t("자동 갱신", "Auto-renew") : t("한 번 결제", "One-time")}</dd>
        </dl>
        <p className="checkout-total"><span>{t("결제 금액", "Total")}</span><strong>{won(trial ? 0 : amount, english)}</strong></p>
        <ul>
          <li><Check size={15} aria-hidden="true" />{t("부가세 포함", "VAT included")}</li>
          {!trial && <li><Check size={15} aria-hidden="true" />{t("결제 후 7일 안, 유료 AI를 쓰지 않았으면 전액 환불", "Full refund within 7 days if paid AI unused")}</li>}
          {mode === "auto" && !trial && <li><Check size={15} aria-hidden="true" />{t("자동 결제 7일 전 메일 안내", "Email 7 days before each charge")}</li>}
          {trial && <li><Check size={15} aria-hidden="true" />{t("체험 뒤 자동 결제 없음", "No charge after the trial")}</li>}
        </ul>
      </aside>
    </main>
  );
}
