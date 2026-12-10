"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useSession } from "@/components/auth/use-session";
import { useCopy } from "@/components/display-preferences";
import {
  CATALOG, OFFLINE_CONFIG, PLANS, forgetPlan, formatDay, loadBillingConfig, monthlyEquivalent, planOwnerId, quarterSaving,
  refreshPlan, usePlanState, won,
  type BillingConfig, type PeriodId, type Plan,
} from "@/lib/billing";
import { PLAN_COPY } from "./plan-copy";
import { PlanIcon } from "./plan-icons";

/** 결제 설정(공개). 서버에 닿지 않으면 결제가 꺼진 것으로 본다. */
export function useBillingConfig(): BillingConfig | null {
  const [config, setConfig] = useState<BillingConfig | null>(null);
  useEffect(() => {
    let alive = true;
    loadBillingConfig().then(value => { if (alive) setConfig(value); }).catch(() => { if (alive) setConfig(OFFLINE_CONFIG); });
    return () => { alive = false; };
  }, []);
  return config;
}

/** 로그인했으면 내 등급을 읽어 둔다(사이드바 배지·요금제 카드가 함께 씀). */
export function usePlan() {
  const session = useSession();
  const state = usePlanState();
  const authenticated = session.status === "authenticated";
  const userId = authenticated ? String(session.user.id) : null;
  useEffect(() => {
    if (session.status === "anonymous") forgetPlan();
    // 처음 읽거나 다른 계정으로 바뀌었으면 새로 읽는다.
    else if (userId && (state.status === "idle" || planOwnerId() !== userId)) void refreshPlan(userId);
  }, [session.status, userId, state.status]);
  return { session, state, me: authenticated && state.status === "ready" ? state.me : null };
}

function Price({ plan, period }: { plan: Plan; period: PeriodId }) {
  const t = useCopy();
  const english = t("ko", "en") === "en";
  const perMonth = plan.id === "free" ? 0 : period === "quarter" ? monthlyEquivalent(plan, "quarter") : plan.price.month;
  const digits = perMonth.toLocaleString("ko-KR");
  return (
    <div className="plan-price">
      <strong>{english ? "₩" + digits : digits}</strong>
      <span>
        <small>{t("원 / 월", "KRW / month")}</small>
        <small>
          {plan.id === "free"
            ? t("카드 등록 없이 무료", "Free, no card needed")
            : period === "quarter"
              ? t(`3개월 청구 금액: ${won(plan.price.quarter)} (부가세 포함)`, `Billed ${won(plan.price.quarter, true)} every 3 months (VAT incl.)`)
              : t("매월 청구 (부가세 포함)", "Billed monthly (VAT incl.)")}
        </small>
      </span>
    </div>
  );
}

type Action = { label: string; href?: string; variant: "primary" | "secondary"; disabled?: boolean };

export function PlanCards() {
  const t = useCopy();
  const [period, setPeriod] = useState<PeriodId>("month");
  const config = useBillingConfig();
  const { session, me } = usePlan();
  const enabled = Boolean(config?.enabled);
  const saving = quarterSaving(PLANS[1]);
  const signedIn = session.status === "authenticated";

  function actionFor(plan: Plan): Action {
    const paidNow = me && (me.status === "active" || me.status === "past_due") ? me.plan : null;
    if (plan.id === "free") {
      if (signedIn && (!me || me.plan === "free")) return { label: t("현재 플랜", "Current plan"), variant: "secondary", disabled: true };
      if (paidNow) return { label: t("구독 관리", "Manage plan"), href: "/settings/billing", variant: "secondary" };
      return { label: t("무료로 시작하기", "Start for free"), href: "/dashboard", variant: "secondary" };
    }
    if (paidNow === plan.id) return { label: t(`${plan.name} 플랜 유지하기`, `Keep ${plan.name}`), href: "/settings/billing", variant: "secondary" };
    if (!config) return { label: t("불러오는 중…", "Loading…"), variant: "secondary", disabled: true };
    if (!enabled) return { label: t("결제 준비 중", "Coming soon"), variant: "secondary", disabled: true };
    return { label: t(`${plan.name} 플랜 시작하기`, `Get ${plan.name}`), href: `/checkout?plan=${plan.id}&period=${period}`, variant: "primary" };
  }

  return (
    <div className="pricing-board">
      <div className="period-switch" role="radiogroup" aria-label={t("결제 기간", "Billing period")}>
        {(["month", "quarter"] as const).map(value => (
          <button key={value} type="button" role="radio" aria-checked={period === value} onClick={() => setPeriod(value)}>
            {value === "month" ? t("1개월", "Monthly") : t("3개월", "3 months")}
            {value === "quarter" && <em>{t(`${saving}% 할인`, `Save ${saving}%`)}</em>}
          </button>
        ))}
      </div>
      {config && !enabled && (
        <p className="pricing-soon" role="status">
          {t("결제를 준비하고 있어요. 지금은 모든 기능을 무료로 쓸 수 있어요.", "Payments are coming soon. Everything is free for now.")}
        </p>
      )}

      <ul className="pricing-grid">
        {PLANS.map(plan => {
          const copy = PLAN_COPY[plan.id];
          const action = actionFor(plan);
          const onTrial = plan.id === "frontier" && me?.trial;
          const trialOpen = plan.id === "frontier" && Boolean(config?.trial_available) && (!me || (me.plan === "free" && !me.trial_used));
          return (
            <li key={plan.id} className="plan-card" data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <div className="plan-head">
                <PlanIcon plan={plan.id} />
                <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
                <p className="plan-tagline">{t(...copy.tagline)}</p>
                <Price plan={plan} period={period} />
                {action.href && !action.disabled
                  ? <Link href={action.href} className="plan-button" data-variant={action.variant}>{action.label}</Link>
                  : <button type="button" className="plan-button" data-variant={action.variant} disabled>{action.label}</button>}
                {plan.id !== "free" && (
                  <p className="plan-note">
                    {onTrial
                      ? t(`체험 중 · ${formatDay(me?.period_end)}에 끝나요`, `On trial until ${formatDay(me?.period_end, true)}`)
                      : t("약정 없음 · 언제든지 해지 가능", "No commitment · cancel anytime")}
                  </p>
                )}
                {trialOpen && (
                  <Link href="/checkout?plan=frontier&mode=trial" className="plan-trial">
                    {t(`카드 없이 ${CATALOG.trial.days}일 체험하기`, `Try ${CATALOG.trial.days} days, no card`)}
                  </Link>
                )}
              </div>
              <div className="plan-body">
                <p>{t(...copy.heading)}</p>
                <ul className="plan-features">
                  {copy.features.map(feature => (
                    <li key={feature[0]}><Check size={16} aria-hidden="true" />{t(...feature)}</li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
