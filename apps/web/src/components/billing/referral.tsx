"use client";

import { Check, Copy, Gift, Share2, Ticket } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";

import { useCopy } from "@/components/display-preferences";
import { ApiError } from "@/lib/api";
import { billingApi, formatDay, formatInvite, inviteLink, normalizeInvite, type ReferralStatus } from "@/lib/billing";

type T = ReturnType<typeof useCopy>;

const TRIAL_PATH = "/checkout?plan=frontier&mode=trial";
const noSubscribe = () => () => {};

/** 로그인한 회원의 친구 초대 현황. 읽지 못하면 null(화면에서 감춘다). 다른 계정으로 바뀌면 이전 값은 쓰지 않는다. */
export function useReferral(userId: string | null) {
  const [state, setState] = useState<{ owner: string; data: ReferralStatus | null } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    billingApi.referral().then(data => data, () => null).then(data => { if (alive) setState({ owner: userId, data }); });
    return () => { alive = false; };
  }, [userId]);
  const update = useCallback((data: ReferralStatus) => { if (userId) setState({ owner: userId, data }); }, [userId]);
  return { referral: userId && state?.owner === userId ? state.data : null, update };
}

export function inviteFormatHint(t: T) {
  return t("초대 코드는 영문·숫자 8자예요(예: ABCD-EFGH).", "Invite codes are 8 letters and digits (e.g. ABCD-EFGH).");
}

/** 내 초대 코드와 링크, 초대 현황. */
function MyInvite({ referral, trialOpen, t }: { referral: ReferralStatus; trialOpen: boolean; t: T }) {
  const code = referral.code ?? "";
  const days = referral.reward_days;
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);
  const shareText = t(`intro에서 이력서를 쓰고 지원서를 자동으로 채워요. 이 링크로 가입하면 초대 코드 ${formatInvite(code)}가 입력돼요.`,
    `I use intro to write my résumé and fill in applications. Sign up with this link and invite code ${formatInvite(code)} is entered for you.`);

  function copy() {
    void navigator.clipboard.writeText(inviteLink(code)).then(() => setCopied(true), () => setCopied(false));
  }
  function share() {
    navigator.share({ title: "intro", text: shareText, url: inviteLink(code) }).catch(() => { /* 공유 창을 닫았다 */ });
  }

  const counts = referral.invited === 0
    ? t("아직 내 링크로 가입한 친구가 없어요.", "No one has joined with your link yet.")
    : t(`초대한 친구 ${referral.invited}명 · 받은 기간 ${referral.earned_days}일`
      + (referral.pending ? ` · 본인확인을 기다리는 친구 ${referral.pending}명` : ""),
    `${referral.invited} invited · ${referral.earned_days} days earned` + (referral.pending ? ` · ${referral.pending} waiting to verify` : ""));

  return (
    <div className="invite-mine">
      <div className="account-identity"><Gift size={20} aria-hidden="true" />
        <div><strong>{t(`친구 한 명마다 ${days}일 더`, `${days} more days for each friend`)}</strong>
          <p>{t(`친구가 내 링크로 가입하고 휴대폰 본인확인을 마치면 ${days}일을 받아요. 체험이 끝났으면 Frontier를 다시 ${days}일 쓰고, 체험 중이면 체험이, 유료 이용 중이면 지금 요금제 기간이 ${days}일 늘어요.`,
            `When a friend signs up with your link and verifies their phone, you get ${days} days: ${days} more days of Frontier after your trial, a longer trial, or a longer paid period.`)}</p></div></div>
      <div className="invite-code">
        <code aria-label={t("내 초대 코드", "Your invite code")}>{formatInvite(code)}</code>
        <button type="button" className="auth-secondary" onClick={copy}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? t("링크를 복사했어요", "Link copied") : t("초대 링크 복사", "Copy invite link")}</button>
        {canShare && <button type="button" className="auth-secondary" onClick={share}><Share2 size={16} aria-hidden="true" />{t("공유", "Share")}</button>}
      </div>
      <p className="invite-stats">{counts}</p>
      {referral.bonus_days > 0 && (
        <p className="billing-note">{t(`친구 초대로 받은 ${referral.bonus_days}일은 체험을 시작할 때 더해져요.`, `The ${referral.bonus_days} days you earned are added when you start your trial.`)}
          {trialOpen && <> <Link href={TRIAL_PATH} className="text-action">{t("체험 시작하기", "Start the trial")}</Link></>}</p>
      )}
    </div>
  );
}

/** 본인확인 전: 코드는 본인확인을 마친 회원에게만 준다(보상받을 사람을 가릴 수 있어야 함). */
function NoCodeYet({ days, trialOpen, t }: { days: number; trialOpen: boolean; t: T }) {
  return (
    <div className="setting-row">
      <div className="account-identity"><Gift size={20} aria-hidden="true" />
        <div><strong>{t("본인확인을 마치면 초대 링크가 생겨요", "Verify your phone to get an invite link")}</strong>
          <p>{t(`친구가 내 링크로 가입하고 본인확인을 마치면 ${days}일을 받아요. 본인확인은 체험을 시작하거나 처음 결제할 때 한 번 해요.`,
            `When a friend signs up with your link and verifies, you get ${days} days. You verify once, when you start the trial or first pay.`)}</p></div></div>
      {trialOpen && <Link href={TRIAL_PATH} className="auth-secondary">{t("체험 시작하기", "Start the trial")}</Link>}
    </div>
  );
}

/** 가입하고 redeem_days 안의 새 회원: 받은 초대 코드를 한 번 입력한다. */
function RedeemForm({ referral, prefill, onChange, t }: {
  referral: ReferralStatus; prefill: string; onChange: (next: ReferralStatus) => void; t: T;
}) {
  const [value, setValue] = useState(prefill ? formatInvite(prefill) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const code = normalizeInvite(value);
    if (!code) { setError(inviteFormatHint(t)); return; }
    setBusy(true); setError("");
    try {
      onChange(await billingApi.redeemReferral(code));
    } catch (cause) {
      setError(cause instanceof ApiError && cause.detail && cause.detail.length < 200 ? cause.detail
        : t("입력하지 못했어요. 잠시 후 다시 시도하세요.", "Couldn't apply it. Try again shortly."));
    } finally { setBusy(false); }
  }

  return (
    <form className="setting-row invite-redeem" onSubmit={submit}>
      <div className="account-identity"><Ticket size={20} aria-hidden="true" />
        <div><strong>{t("받은 초대 코드 입력", "Enter an invite code")}</strong>
          <p>{prefill && t("받은 초대 코드를 넣어 두었어요. 확인하고 ‘입력’을 누르세요. ", "We filled in the code you received. Check it and press Apply. ")}
            {t(`가입하고 ${referral.redeem_days}일 안(${formatDay(referral.redeem_until)}까지) 한 번 입력할 수 있어요. 휴대폰 본인확인을 마치면 초대한 친구가 ${referral.reward_days}일을 받아요.`,
              `You can enter one within ${referral.redeem_days} days of joining (until ${formatDay(referral.redeem_until, true)}). Once you verify your phone, your friend gets ${referral.reward_days} days.`)}</p></div></div>
      <div className="invite-redeem-field">
        <input aria-label={t("초대 코드", "Invite code")} value={value} onChange={event => setValue(event.target.value.toUpperCase())}
          placeholder="ABCD-EFGH" maxLength={11} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="auth-code"
          aria-invalid={error ? true : undefined} />
        <button type="submit" className="auth-secondary" disabled={busy || !value.trim()}>{busy ? t("확인 중…", "Checking…") : t("입력", "Apply")}</button>
      </div>
      {error && <p className="checkout-error invite-error" role="alert">{error}</p>}
    </form>
  );
}

/** 내가 입력한 초대 코드와 그 결과. */
function Redeemed({ referral, trialOpen, t }: { referral: ReferralStatus; trialOpen: boolean; t: T }) {
  const redeemed = referral.redeemed;
  if (!redeemed) return null;
  const days = referral.reward_days;
  const note = redeemed.status === "pending"
    ? t(`휴대폰 본인확인을 마치면 초대한 친구가 ${days}일을 받아요. 본인확인은 체험을 시작하거나 처음 결제할 때 해요.`,
      `Once you verify your phone, your friend gets ${days} days. You verify when you start the trial or first pay.`)
    : redeemed.status === "rewarded"
      ? t(`초대한 친구에게 ${days}일이 더해졌어요.`, `Your friend got ${days} more days.`)
      : t("처음 intro에 가입한 분만 초대로 셀 수 있어요. 이번 초대는 조건에 맞지 않아 초대한 친구에게 기간이 더해지지 않았어요.",
        "Only people new to intro count as invited, so this invite didn't add days for your friend.");
  return (
    <div className="setting-row">
      <div className="account-identity"><Ticket size={20} aria-hidden="true" />
        <div><strong>{t(`초대 코드 ${formatInvite(redeemed.code)}를 입력했어요`, `You entered invite code ${formatInvite(redeemed.code)}`)}</strong>
          <p>{note}</p></div></div>
      {redeemed.status === "pending" && trialOpen && <Link href={TRIAL_PATH} className="auth-secondary">{t("체험 시작하기", "Start the trial")}</Link>}
    </div>
  );
}

/**
 * 설정 › 구독·사용량의 '친구 초대'. 결제와 본인확인이 켜져 있을 때만 그린다(referral.available).
 * prefill: 초대 링크로 왔지만 아직 입력하지 못한 코드(?invite=). 새 회원이면 입력 칸에 넣어 둔다.
 */
export function InviteSection({ referral, prefill, trialOpen, onChange }: {
  referral: ReferralStatus; prefill: string; trialOpen: boolean; onChange: (next: ReferralStatus) => void;
}) {
  const t = useCopy();
  // 화면이 데이터를 받은 뒤에 그려지므로 주소의 #invite로 직접 옮겨 준다.
  useEffect(() => {
    if (window.location.hash === "#invite") document.getElementById("invite")?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <section className="settings-group" id="invite" aria-labelledby="invite-title">
      <h2 id="invite-title">{t("친구 초대", "Invite friends")}</h2>
      <div className="settings-list">
        {referral.code ? <MyInvite referral={referral} trialOpen={trialOpen} t={t} /> : <NoCodeYet days={referral.reward_days} trialOpen={trialOpen} t={t} />}
        {referral.can_redeem && <RedeemForm referral={referral} prefill={prefill} onChange={onChange} t={t} />}
        <Redeemed referral={referral} trialOpen={trialOpen} t={t} />
      </div>
    </section>
  );
}
