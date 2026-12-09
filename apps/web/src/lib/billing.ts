/**
 * 구독·결제(설계: docs/design/billing.md).
 * - 요금표는 plans.json(서버 apps/api/intro/billing/plans.json의 사본, 서버 테스트가 같은지 확인)에서 읽는다.
 *   금액은 서버가 다시 정하므로 화면 표시용이다.
 * - 결제 대행사는 토스페이먼츠. 서버가 꺼져 있거나(정적 미리보기) 결제를 켜지 않았으면 "결제 준비 중".
 * - 가짜 결제(개발용)일 때는 토스 대신 화면 안의 테스트 결제창이 같은 리다이렉트 값을 만든다.
 */
import { useSyncExternalStore } from "react";

import { api } from "./api";
import catalog from "./plans.json";

export type PlanId = "free" | "lite" | "frontier";
export type PaidPlanId = Exclude<PlanId, "free">;
export type PeriodId = "month" | "quarter";

export type Plan = {
  id: PlanId;
  name: string;
  price: Record<PeriodId, number>;
  tier: "basic" | "advanced" | "frontier";
  limits: { daily?: number; hourly?: number; frontier?: number };
};

type Catalog = {
  currency: "KRW";
  plans: Plan[];
  periods: Record<PeriodId, { months: number; days: number }>;
  trial: { plan: PlanId; days: number; frontier: number };
  refund_days: number;
  minimum_age: number;
};

export const CATALOG = catalog as Catalog;
export const PLANS = CATALOG.plans;
export const PAID_PLANS: PaidPlanId[] = ["lite", "frontier"];

export function planOf(id: PlanId): Plan {
  return PLANS.find(plan => plan.id === id) ?? PLANS[0];
}

export function isPaidPlan(value: string | null | undefined): value is PaidPlanId {
  return value === "lite" || value === "frontier";
}

export function isPeriod(value: string | null | undefined): value is PeriodId {
  return value === "month" || value === "quarter";
}

/** 3개월 결제의 한 달 값(10원 단위 버림). */
export function monthlyEquivalent(plan: Plan, period: PeriodId): number {
  const months = CATALOG.periods[period].months;
  return Math.floor(plan.price[period] / months / 10) * 10;
}

/** 3개월 결제가 1개월씩 세 번보다 싼 비율(%, 정수 내림). */
export function quarterSaving(plan: Plan): number {
  if (!plan.price.month) return 0;
  return Math.floor((1 - plan.price.quarter / (plan.price.month * 3)) * 100);
}

export function won(amount: number, english = false): string {
  const digits = amount.toLocaleString("ko-KR");
  return english ? "₩" + digits : digits + "원";
}

export function periodLabel(period: PeriodId, english = false): string {
  if (english) return period === "month" ? "1 month" : "3 months";
  return period === "month" ? "1개월" : "3개월";
}

export function formatDay(iso: string | null | undefined, english = false): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(english ? "en-US" : "ko-KR", { year: "numeric", month: "short", day: "numeric" });
}

// --- 서버 응답 -------------------------------------------------------------------------------

export type BillingConfig = {
  enabled: boolean;
  provider: "off" | "fake" | "toss" | string;
  identity_required: boolean;
  identity_provider: "off" | "fake" | "toss_cert" | string;
  trial_available: boolean;
  client_keys: { payment: string; billing: string };
};

export const OFFLINE_CONFIG: BillingConfig = {
  enabled: false,
  provider: "off",
  identity_required: false,
  identity_provider: "off",
  trial_available: false,
  client_keys: { payment: "", billing: "" },
};

export type Usage = {
  today: number;
  daily_limit: number;
  hour: number;
  hourly_limit: number;
  frontier_used: number;
  frontier_limit: number;
  month: number;
};

export type PlanStatus = {
  plan: PlanId;
  plan_name: string;
  status: "free" | "active" | "past_due" | "trial";
  trial: boolean;
  trial_used: boolean;
  period: PeriodId | null;
  period_start: string | null;
  period_end: string | null;
  auto_renew: boolean;
  card: { company: string; number: string } | null;
  next_payment: { at: string; amount: number } | null;
  usage: Usage;
  identity: { verified: boolean; verified_at: string | null; adult: boolean | null };
  enforced: boolean;
};

export type PaymentRecord = {
  order_id: string;
  kind: "one_time" | "billing_first" | "renewal" | string;
  plan: PlanId;
  period: PeriodId;
  amount: number;
  refunded_amount: number;
  status: "done" | "failed" | "canceled" | "partial_canceled" | string;
  method: string;
  easy_pay_provider: string;
  approved_at: string | null;
  receipt_url: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
};

export type RefundQuote = { amount: number; reason: string; message: string; order_id: string | null };

export const billingApi = {
  config: () => api<BillingConfig>("/billing/config"),
  me: () => api<PlanStatus>("/billing/me"),
  payments: () => api<PaymentRecord[]>("/billing/payments"),
  startIdentity: () =>
    api<{ tx_id: string; auth_url: string; provider: string }>("/billing/identity/start", { method: "POST" }),
  completeIdentity: (txId: string) =>
    api<PlanStatus["identity"]>("/billing/identity/complete", { method: "POST", body: JSON.stringify({ tx_id: txId }) }),
  startTrial: () => api<PlanStatus>("/billing/trial", { method: "POST" }),
  createOrder: (plan: PaidPlanId, period: PeriodId) =>
    api<{ order_id: string; order_name: string; amount: number; customer_key: string }>("/billing/orders", {
      method: "POST",
      body: JSON.stringify({ plan, period }),
    }),
  confirmOrder: (body: { payment_key: string; order_id: string; amount: number }) =>
    api<{ payment: PaymentRecord; me: PlanStatus }>("/billing/orders/confirm", { method: "POST", body: JSON.stringify(body) }),
  startAuto: (plan: PaidPlanId, period: PeriodId) =>
    api<{ customer_key: string; plan: PaidPlanId; period: PeriodId; order_name: string; amount: number }>("/billing/auto/start", {
      method: "POST",
      body: JSON.stringify({ plan, period }),
    }),
  completeAuto: (body: { auth_key: string; customer_key: string; plan: PaidPlanId; period: PeriodId }) =>
    api<{ payment: PaymentRecord | null; me: PlanStatus }>("/billing/auto/complete", { method: "POST", body: JSON.stringify(body) }),
  setAutoRenew: (enabled: boolean) =>
    api<PlanStatus>("/billing/auto-renew", { method: "POST", body: JSON.stringify({ enabled }) }),
  refundQuote: () => api<RefundQuote>("/billing/refund-quote"),
  refund: () => api<{ refund: RefundQuote; me: PlanStatus }>("/billing/refund", { method: "POST" }),
};

// --- 결제 설정(공개) -----------------------------------------------------------------------

let configPromise: Promise<BillingConfig> | null = null;

/** 서버에 연결할 수 없으면(정적 미리보기 등) 결제가 꺼진 설정으로 본다. */
export function loadBillingConfig(): Promise<BillingConfig> {
  configPromise ??= billingApi.config().catch(() => OFFLINE_CONFIG);
  return configPromise;
}

// --- 내 등급(여러 화면이 함께 쓰는 저장소) --------------------------------------------------

export type PlanState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; me: PlanStatus }
  | { status: "unavailable" };

let planState: PlanState = { status: "idle" };
let planOwner: string | null = null; // 지금 등급이 누구의 것인지(계정 전환 감지)
let inflight: Promise<PlanState> | null = null;
const planListeners = new Set<() => void>();

function emitPlan(next: PlanState) {
  planState = next;
  for (const listener of planListeners) listener();
}

export function planOwnerId(): string | null {
  return planOwner;
}

/** 로그인한 회원의 등급을 다시 읽는다. 결제·환불·자동 갱신 변경 뒤에 부른다. 같은 회원의 요청은 하나로 합친다. */
export function refreshPlan(owner: string | null = planOwner): Promise<PlanState> {
  if (inflight && owner === planOwner) return inflight;
  planOwner = owner;
  if (planState.status !== "ready") emitPlan({ status: "loading" });
  const request: Promise<PlanState> = billingApi.me().then(
    me => { if (planOwner === owner) emitPlan({ status: "ready", me }); },
    () => { if (planOwner === owner) emitPlan({ status: "unavailable" }); },
  ).then(() => {
    if (inflight === request) inflight = null;
    return planState;
  });
  inflight = request;
  return request;
}

export function setPlan(me: PlanStatus) {
  emitPlan({ status: "ready", me });
}

/** 로그아웃하면 이전 회원의 등급을 버린다. */
export function forgetPlan() {
  planOwner = null;
  inflight = null;
  if (planState.status !== "idle") emitPlan({ status: "idle" });
}

export function usePlanState(): PlanState {
  return useSyncExternalStore(
    listener => {
      planListeners.add(listener);
      return () => planListeners.delete(listener);
    },
    () => planState,
    () => planState,
  );
}

// --- 토스페이먼츠 SDK v2 -----------------------------------------------------------------

export const TOSS_SDK = "https://js.tosspayments.com/v2/standard";

type TossWidgets = {
  setAmount(amount: { currency: "KRW"; value: number }): Promise<void>;
  renderPaymentMethods(options: { selector: string; variantKey?: string }): Promise<unknown>;
  renderAgreement(options: { selector: string; variantKey?: string }): Promise<unknown>;
  requestPayment(options: { orderId: string; orderName: string; successUrl: string; failUrl: string }): Promise<void>;
};

type TossPayment = {
  requestBillingAuth(options: { method: "CARD"; successUrl: string; failUrl: string }): Promise<void>;
};

export type TossPaymentsInstance = {
  widgets(options: { customerKey: string }): TossWidgets;
  payment(options: { customerKey: string }): TossPayment;
};

declare global {
  interface Window {
    TossPayments?: (clientKey: string) => TossPaymentsInstance;
  }
}

let sdkPromise: Promise<(clientKey: string) => TossPaymentsInstance> | null = null;

export function loadTossPayments(): Promise<(clientKey: string) => TossPaymentsInstance> {
  if (window.TossPayments) return Promise.resolve(window.TossPayments);
  sdkPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TOSS_SDK;
    script.async = true;
    script.onload = () => (window.TossPayments ? resolve(window.TossPayments) : reject(new Error("toss_sdk_missing")));
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("toss_sdk_failed"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

/** 결제 결과 화면 주소. 정적 미리보기(trailingSlash)에서도 같은 경로로 열린다. */
export function returnUrl(path: "/checkout/success" | "/checkout/fail", params: Record<string, string>): string {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

/** 가짜 결제의 paymentKey(서버 FakeGateway 규칙: fake_<수단>_<무작위>). */
export function fakePaymentKey(method: string): string {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, "0")).join("");
  return `fake_${method}_${random}`;
}
