"use client";

import { Check, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useSession } from "@/components/auth/use-session";
import { useCopy } from "@/components/display-preferences";
import {
  CATALOG, OFFLINE_CONFIG, PLANS, forgetPlan, loadBillingConfig, monthlyEquivalent, planOwnerId, quarterSaving, refreshPlan,
  usePlanState, won,
  type BillingConfig, type PeriodId, type Plan,
} from "@/lib/billing";
import { PLAN_COPY } from "./plan-copy";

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
  const amount = plan.price[period];
  return (
    <div className="plan-price">
      <p>
        <strong>{won(amount, english)}</strong>
        <span>{period === "month" || plan.id === "free" ? t("/ 월", "/ month") : t("/ 3개월", "/ 3 months")}</span>
      </p>
      <small>
        {plan.id === "free"
          ? t("카드 등록 없이 바로 써요", "No card needed")
          : period === "quarter"
            ? t(`월 ${won(monthlyEquivalent(plan, "quarter"))}꼴 · ${quarterSaving(plan)}% 할인 · 부가세 포함`,
              `${won(monthlyEquivalent(plan, "quarter"), true)}/mo · save ${quarterSaving(plan)}% · VAT incl.`)
            : t("부가세 포함", "VAT included")}
      </small>
    </div>
  );
}

export function PlanCards() {
  const t = useCopy();
  const [period, setPeriod] = useState<PeriodId>("month");
  const config = useBillingConfig();
  const { session, me } = usePlan();
  const enabled = Boolean(config?.enabled);
  const saving = quarterSaving(PLANS[1]);

  return (
    <div className="pricing-board">
      <div className="pricing-controls">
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
      </div>

      <ul className="pricing-grid">
        {PLANS.map(plan => {
          const copy = PLAN_COPY[plan.id];
          const current = me?.plan === plan.id && me.status !== "free" ? me : null;
          const onFree = !me || me.plan === "free";
          const trialOpen = plan.id === "frontier" && Boolean(config?.trial_available) && onFree && !me?.trial_used;
          return (
            <li key={plan.id} className="plan-card" data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <header>
                <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
                {plan.id === "frontier" && (
                  <span className="plan-tag"><Sparkles size={14} aria-hidden="true" />{t(`${CATALOG.trial.days}일 무료 체험`, `${CATALOG.trial.days}-day free trial`)}</span>
                )}
                {current && <span className="plan-tag plan-tag-current">{current.trial ? t("체험 중", "On trial") : t("이용 중", "Current")}</span>}
                {plan.id === "free" && session.status === "authenticated" && onFree && (
                  <span className="plan-tag plan-tag-current">{t("지금 쓰는 중", "Current")}</span>
                )}
              </header>
              <p className="plan-tagline">{t(...copy.tagline)}</p>
              <Price plan={plan} period={period} />

              <div className="plan-actions">
                {plan.id === "free" ? (
                  <Link href="/dashboard" className="plan-button" data-variant="quiet">
                    {session.status === "authenticated" ? t("작성하러 가기", "Go to my résumé") : t("무료로 시작", "Start free")}
                  </Link>
                ) : current ? (
                  <Link href="/settings/billing" className="plan-button" data-variant="quiet">{t("구독·사용량 보기", "View plan & usage")}</Link>
                ) : enabled ? (
                  <Link href={`/checkout?plan=${plan.id}&period=${period}`} className="plan-button" data-variant={plan.id === "frontier" ? "bright" : "solid"}>
                    {t(`${plan.name} 시작하기`, `Get ${plan.name}`)}
                  </Link>
                ) : (
                  <button type="button" className="plan-button" data-variant="quiet" disabled>
                    {config ? t("결제 준비 중", "Coming soon") : t("불러오는 중…", "Loading…")}
                  </button>
                )}
                {trialOpen && (
                  <Link href="/checkout?plan=frontier&mode=trial" className="plan-trial">
                    {t("카드 없이 7일 체험하기", "Try 7 days, no card")}
                  </Link>
                )}
              </div>

              <ul className="plan-features">
                {copy.features.map(feature => (
                  <li key={feature[0]}><Check size={16} aria-hidden="true" />{t(...feature)}</li>
                ))}
              </ul>
              {copy.fine && <p className="plan-fine">{t(...copy.fine)}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
