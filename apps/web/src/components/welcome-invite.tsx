"use client";

import { Gift, X } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";

import { useSession } from "@/components/auth/use-session";
import { useBillingConfig } from "@/components/billing/plan-cards";
import { useCopy } from "@/components/display-preferences";
import { CATALOG, planOf } from "@/lib/billing";

/** 닫은 뒤에는 이 기간 동안 다시 띄우지 않는다. 가입을 강요하지 않는다. */
const SNOOZE_KEY = "intro.welcome";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const TRIAL_PATH = "/checkout?plan=frontier&mode=trial";

const noSubscribe = () => () => {};

function snoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY));
    return at > 0 && Date.now() - at < SNOOZE_MS;
  } catch {
    return false; // 저장소를 못 쓰면 이번 방문에서만 닫는다
  }
}

function outside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX >= box.right ||
    event.clientY < box.top || event.clientY >= box.bottom;
}

/**
 * 랜딩의 '서비스 이용하러 가기'(/dashboard?welcome=1)로 들어온 로그인 전 방문자에게
 * 플랫폼 화면 위에(뒤는 흐리게) 회원가입을 권하는 안내. 닫기·Esc·바깥 클릭·'나중에 할게요'로 닫고 Free로 그대로 쓴다.
 * 체험을 열 수 없을 때(결제·본인확인 꺼짐)는 일주일 무료를 약속하지 않고 계정 보관만 안내한다.
 * 로그인 서버에 닿지 않으면(가입할 수 없음) 띄우지 않는다.
 */
export function WelcomeInvite() {
  const t = useCopy();
  const id = useId();
  const session = useSession();
  const config = useBillingConfig();
  const asked = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("welcome") === "1", () => false);
  const wasSnoozed = useSyncExternalStore(noSubscribe, snoozed, () => true);
  const [closed, setClosed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const later = useRef<HTMLButtonElement>(null);
  const backdropPress = useRef(false);

  const visible = asked && !closed && !wasSnoozed && session.status === "anonymous" && config !== null;

  useLayoutEffect(() => {
    if (!visible) return;
    const element = dialog.current!;
    element.showModal();
    later.current?.focus({ preventScroll: true }); // 실수로 가입 쪽을 누르지 않도록 '나중에'에 둔다
    return () => element.close();
  }, [visible]);

  if (!visible) return null;

  function dismiss() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      /* 이번 방문에서만 닫는다 */
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("welcome");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setClosed(true);
  }

  const trial = config.trial_available;
  const days = CATALOG.trial.days;
  const week = days === 7 ? t("일주일", "a week") : t(`${days}일`, `${days} days`);
  const freeDaily = planOf("free").limits.daily ?? 0;
  const signupHref = "/auth/signup" + (trial ? "?next=" + encodeURIComponent(TRIAL_PATH) : "");

  return (
    <dialog ref={dialog} className="confirm-dialog welcome-dialog" aria-labelledby={id + "-title"} aria-describedby={id + "-description"}
      lang={t("ko", "en")}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onPointerDown={event => { backdropPress.current = outside(event); }}
      onPointerCancel={() => { backdropPress.current = false; }}
      onClick={event => {
        if (backdropPress.current && outside(event)) dismiss();
        backdropPress.current = false;
      }}>
      <button type="button" className="welcome-close" onClick={dismiss} aria-label={t("닫기", "Close")}><X size={19} aria-hidden="true" /></button>
      <span className="confirm-symbol" aria-hidden="true"><Gift size={21} /></span>
      <h2 id={id + "-title"}>{trial
        ? t(`회원가입하고 ${week} 무료로 이용해보세요!`, `Sign up and try intro free for ${week}!`)
        : t("회원가입하고 이력서를 어디서든 이어서 쓰세요", "Sign up to pick up your résumé anywhere")}</h2>
      <p id={id + "-description"}>{trial
        ? t(`카드 등록 없이 최상위 AI(Frontier)를 ${days}일 동안 써 볼 수 있어요. ${days}일이 지나도 자동으로 결제되지 않아요.`,
          `Use the top-tier AI (Frontier) for ${days} days with no card. It never turns into a charge.`)
        : t("가입하면 이력서가 계정에 암호화되어 저장되고 다른 기기에서도 이어 쓸 수 있어요.",
          "With an account your résumé is stored encrypted and available on any device.")}</p>
      <p className="welcome-free">{freeDaily > 0
        ? t(`가입하지 않아도 Free로 바로 쓸 수 있어요(AI 하루 ${freeDaily}회). 가입은 언제든 할 수 있어요.`,
          `You can also keep using the free plan without an account (${freeDaily} AI uses a day). You can sign up any time.`)
        : t("가입하지 않아도 바로 쓸 수 있어요. 가입은 언제든 할 수 있어요.", "You can keep using intro without an account. Sign up any time.")}</p>
      <div className="welcome-actions">
        <Link href={signupHref} className="action-solid">{trial ? t(`회원가입하고 ${week} 무료 체험`, `Sign up for the free ${week}`) : t("회원가입", "Sign up")}</Link>
        <button ref={later} type="button" className="auth-secondary" onClick={dismiss}>{t("나중에 할게요", "Maybe later")}</button>
      </div>
      <p className="welcome-login">{t("이미 계정이 있나요?", "Already have an account?")} <Link href="/auth/login?next=/dashboard" className="text-action">{t("로그인", "Sign in")}</Link></p>
    </dialog>
  );
}
