"use client";

import { Alert } from "@/components/ui-feedback";
import { LinkButton } from "@/components/ui";
import { useCopy } from "@/components/display-preferences";
import { formatDay, type PlanStatus } from "@/lib/billing";
import { usePlan } from "./plan-cards";

type Issue = NonNullable<PlanStatus["payment_issue"]>;
type T = ReturnType<typeof useCopy>;

/**
 * 자동 결제 실패 안내 문구. 무슨 일이 있었는지(제목) → 이유와 기한(본문) → 할 일(버튼) 순서로 쓴다.
 * 카드를 바꿔야 하는 경우(정지·분실·만료)는 danger, 잔액·한도는 warning, 그 밖은 info로 보여 준다.
 */
export function issueCopy(issue: Issue, t: T) {
  const deadline = issue.ends_at ? formatDay(issue.ends_at) : "";
  const deadlineEn = issue.ends_at ? formatDay(issue.ends_at, true) : "";
  const retry = issue.retry_at ? formatDay(issue.retry_at) : "";
  const retryEn = issue.retry_at ? formatDay(issue.retry_at, true) : "";
  if (issue.reason === "card_unusable") {
    return {
      tone: "danger" as const,
      title: t("등록한 카드로 결제하지 못했어요", "We couldn't charge your saved card"),
      body: t(`카드가 정지되었거나 유효기간이 지났을 수 있어요. ${deadline}까지 카드를 바꾸면 이용이 끊기지 않아요. 그때까지는 지금 등급을 그대로 써요.`,
        `The card may be suspended or expired. Change it by ${deadlineEn} to keep your plan; until then it stays on.`),
      cta: t("카드 변경하기", "Change card"),
    };
  }
  if (issue.reason === "insufficient") {
    return {
      tone: "warning" as const,
      title: t("카드 잔액이나 한도가 부족해요", "Your card has insufficient funds or limit"),
      body: t(`${retry}에 다시 결제를 시도해요. 체크카드라면 잔액을 채우거나 다른 카드로 바꿔 주세요. ${deadline}까지 결제되지 않으면 Free로 바뀌어요.`,
        `We'll try again on ${retryEn}. Top up a debit card or switch cards. If it still fails by ${deadlineEn}, you'll move to Free.`),
      cta: t("카드 변경하기", "Change card"),
    };
  }
  return {
    tone: "info" as const,
    title: t("자동 결제를 마치지 못했어요", "We couldn't complete the automatic payment"),
    body: t(`${retry}에 다시 시도해요. 그동안은 지금 등급을 그대로 써요.`, `We'll try again on ${retryEn}. Your plan stays on until then.`),
    cta: t("결제 수단 보기", "Review payment method"),
  };
}

/** 앱 맨 위 배너. 결제 실패로 재시도 중일 때만 나온다. */
export function PaymentIssueBanner() {
  const t = useCopy();
  const { me } = usePlan();
  const issue = me?.payment_issue;
  if (!issue) return null;
  const copy = issueCopy(issue, t);
  return (
    <Alert
      layout="banner"
      tone={copy.tone}
      title={copy.title}
      action={<LinkButton href="/settings/billing#card" variant="primary" size="sm">{copy.cta}</LinkButton>}
    >
      {copy.body}
    </Alert>
  );
}
