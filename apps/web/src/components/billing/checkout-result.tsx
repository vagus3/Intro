"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useSession } from "@/components/auth/use-session";
import { useCopy } from "@/components/display-preferences";
import { ApiError } from "@/lib/api";
import { billingApi, formatDay, isPaidPlan, isPeriod, planOf, setPlan, won, type PaymentRecord, type PlanStatus } from "@/lib/billing";
import { useQuery } from "./checkout";

type State =
  | { status: "working" }
  | { status: "done"; me: PlanStatus; payment: PaymentRecord | null }
  | { status: "error"; message: string; retry: string };

/** 결제창 successUrl: 받은 값으로 서버 승인(한 번 결제) 또는 빌링키 발급·첫 결제(자동 갱신)를 마친다. */
export function CheckoutSuccess() {
  const t = useCopy();
  const query = useQuery();
  const session = useSession();
  const [state, setState] = useState<State>({ status: "working" });
  const started = useRef(false);

  const plan = query?.get("plan");
  const period = query?.get("period");
  const retry = `/checkout?plan=${isPaidPlan(plan) ? plan : "lite"}&period=${isPeriod(period) ? period : "month"}`;

  useEffect(() => {
    if (!query || started.current || session.status !== "authenticated") return;
    started.current = true;
    const isCard = query.get("mode") === "card";
    const run = isCard
      ? billingApi.completeCardChange({ auth_key: query.get("authKey") ?? "", customer_key: query.get("customerKey") ?? "" })
        .then(me => ({ me, payment: null }))
      : query.get("mode") === "auto"
      ? (isPaidPlan(plan) && isPeriod(period)
        ? billingApi.completeAuto({ auth_key: query.get("authKey") ?? "", customer_key: query.get("customerKey") ?? "", plan, period })
        : Promise.reject(new ApiError(400, t("요금제 정보가 없어요.", "Missing plan details."))))
      : billingApi.confirmOrder({
        payment_key: query.get("paymentKey") ?? "",
        order_id: query.get("orderId") ?? "",
        amount: Number(query.get("amount") ?? "0"),
      });
    run.then(result => {
      setPlan(result.me);
      setState({ status: "done", me: result.me, payment: result.payment });
      // 결제 키가 주소에 남지 않게 지운다(새로고침해도 다시 승인하지 않음).
      window.history.replaceState(null, "", window.location.pathname);
    }).catch(cause => {
      setState({
        status: "error",
        retry,
        message: cause instanceof ApiError && cause.detail.length < 200 ? cause.detail
          : t("결제를 마치지 못했어요. 잠시 후 다시 시도하세요.", "We couldn't finish the payment. Try again shortly."),
      });
    });
  }, [query, session.status, t, plan, period, retry]);

  if (state.status === "working" && (session.status === "anonymous" || session.status === "unavailable")) {
    return (
      <main className="checkout-result" data-tone="fail">
        <CircleAlert size={40} aria-hidden="true" />
        <h1>{t("결제를 마치지 못했어요", "Payment not completed")}</h1>
        <p role="alert">{t("로그인이 풀려 결제를 마치지 못했어요. 다시 로그인한 뒤 결제 내역을 확인하세요. 승인되지 않은 결제는 청구되지 않아요.",
          "You were signed out before we could finish. Sign in and check your payments; unapproved payments aren't charged.")}</p>
        <div className="checkout-actions">
          <Link href={"/auth/login?next=" + encodeURIComponent("/settings/billing")} className="action-solid">{t("로그인", "Sign in")}</Link>
          <Link href={retry} className="auth-secondary">{t("다시 시도", "Try again")}</Link>
        </div>
      </main>
    );
  }
  if (state.status === "working") {
    return (
      <main className="checkout-result" aria-busy="true">
        <LoaderCircle size={40} aria-hidden="true" className="animate-spin" />
        <h1>{t("결제를 확인하고 있어요", "Confirming your payment")}</h1>
        <p>{t("창을 닫지 마세요. 몇 초면 끝나요.", "Please keep this window open. It only takes a few seconds.")}</p>
      </main>
    );
  }
  if (state.status === "error") {
    return (
      <main className="checkout-result" data-tone="fail">
        <CircleAlert size={40} aria-hidden="true" />
        <h1>{t("결제를 마치지 못했어요", "Payment not completed")}</h1>
        <p role="alert">{state.message}</p>
        <div className="checkout-actions">
          <Link href={state.retry} className="action-solid">{t("다시 시도", "Try again")}</Link>
          <Link href="/settings/billing" className="auth-secondary">{t("구독·사용량 보기", "View plan & usage")}</Link>
        </div>
      </main>
    );
  }
  const { me, payment } = state;
  const current = planOf(me.plan);
  if (query?.get("mode") === "card") {
    return (
      <main className="checkout-result">
        <CircleCheck size={40} aria-hidden="true" />
        <h1>{t("카드를 바꿨어요", "Card updated")}</h1>
        <p>{t("돈은 나가지 않았어요. 다음 결제부터 새 카드로 청구돼요.", "You weren't charged. The next payment uses the new card.")}</p>
        <div className="checkout-actions">
          <Link href="/settings/billing" className="action-solid">{t("구독·사용량 보기", "View plan & usage")}</Link>
        </div>
      </main>
    );
  }
  return (
    <main className="checkout-result">
      <CircleCheck size={40} aria-hidden="true" />
      <h1>{t(`${current.name}을(를) 시작했어요`, `You're on ${current.name}`)}</h1>
      <p>
        {payment
          ? t(`${won(payment.amount)}을 결제했어요. ${formatDay(me.period_end)}까지 이용할 수 있어요.`,
            `Paid ${won(payment.amount, true)}. Your plan runs until ${formatDay(me.period_end, true)}.`)
          : t(`카드를 등록했어요. ${formatDay(me.period_end)}에 첫 자동 결제를 해요.`, `Card added. The first automatic charge is on ${formatDay(me.period_end, true)}.`)}
        {me.auto_renew && payment && t(" 자동 갱신이 켜져 있고, 결제 7일 전에 메일로 알려 드려요.", " Auto-renewal is on; we'll email you 7 days before each charge.")}
      </p>
      <div className="checkout-actions">
        <Link href="/dashboard" className="action-solid">{t("작성하러 가기", "Start writing")}</Link>
        <Link href="/settings/billing" className="auth-secondary">{t("구독·사용량 보기", "View plan & usage")}</Link>
        {payment?.receipt_url && <a href={payment.receipt_url} target="_blank" rel="noopener noreferrer" className="text-action">{t("영수증", "Receipt")}</a>}
      </div>
    </main>
  );
}

/** 결제창 failUrl: 토스가 보낸 code·message를 보여 주고 다시 시도하게 한다. 승인은 부르지 않는다. */
export function CheckoutFail() {
  const t = useCopy();
  const query = useQuery();
  const plan = query?.get("plan");
  const period = query?.get("period");
  const retry = query?.get("mode") === "card"
    ? "/settings/billing"
    : `/checkout?plan=${isPaidPlan(plan) ? plan : "lite"}&period=${isPeriod(period) ? period : "month"}${query?.get("mode") === "auto" ? "&mode=auto" : ""}`;
  const cancelled = query?.get("code") === "PAY_PROCESS_CANCELED" || query?.get("code") === "USER_CANCEL";
  const detail = (query?.get("message") ?? "").slice(0, 160);
  return (
    <main className="checkout-result" data-tone="fail">
      <CircleAlert size={40} aria-hidden="true" />
      <h1>{cancelled ? t("결제를 취소했어요", "Payment cancelled") : t("결제하지 못했어요", "Payment failed")}</h1>
      <p>{detail || t("결제창에서 결제가 끝나지 않았어요. 돈은 나가지 않았어요.", "The payment wasn't completed in the window. You weren't charged.")}</p>
      <div className="checkout-actions">
        <Link href={retry} className="action-solid">{t("다시 시도", "Try again")}</Link>
        <Link href="/pricing" className="auth-secondary">{t("요금제 보기", "View pricing")}</Link>
      </div>
    </main>
  );
}
