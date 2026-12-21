"use client";

import { Copy, Download, Fingerprint, KeyRound, LifeBuoy, LogOut, Mail, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { api, ApiError } from "@/lib/api";
import {
  addPasskey, AuthUnavailableError, clearLocalData, confirmReauthCode, errorMessage, getRecoveryCodes, isAuthenticated,
  listAuthenticators, logout, needsReauth, passkeyReauth, passkeysSupported, regenerateRecoveryCodes, removePasskeys,
  requestReauthCode, type AuthResult,
  type AuthUser, type Authenticator,
} from "@/lib/auth";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { flushAllDocs } from "@/lib/doc-store";
import { useCopy } from "@/components/display-preferences";
import { UnavailableNotice } from "./auth-forms";
import { applySession, markUnavailable, useSession } from "./use-session";

type T = ReturnType<typeof useCopy>;

function failure(cause: unknown, t: T) {
  if (cause instanceof AuthUnavailableError) {
    markUnavailable();
    return t("로그인 서버에 연결할 수 없어요.", "The sign-in server is unreachable.");
  }
  if (cause instanceof DOMException || (cause instanceof Error && cause.message === "passkey_cancelled"))
    return t("패스키 확인을 취소했어요.", "The passkey prompt was cancelled.");
  return t("요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.", "Something went wrong. Try again shortly.");
}

/** 확인 대화상자와 같은 모양의 모달. 단계가 있는 작업(본인 확인, 탈퇴)에 쓴다. */
export function AuthDialog({ title, destructive, onDismiss, busy, children }: {
  title: string; destructive?: boolean; onDismiss: () => void; busy: boolean; children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      requestAnimationFrame(() => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); });
    };
  }, []);
  return (
    <dialog ref={dialog} className="confirm-dialog auth-dialog" data-destructive={destructive || undefined} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}>
      <span className="confirm-symbol" aria-hidden="true">{destructive ? <Trash2 size={21} /> : <KeyRound size={21} />}</span>
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  );
}

/** 민감한 작업 전 본인 확인: 이메일로 받은 코드 또는 등록한 패스키. */
export function ReauthStep({ user, hasPasskey, onDone, onCancel, t }: {
  user: AuthUser; hasPasskey: boolean; onDone: () => void; onCancel: () => void; t: T;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(task: () => Promise<AuthResult>, fallback: string, ownMessage = false) {
    setBusy(true); setError("");
    try {
      const result = await task();
      if (isAuthenticated(result)) { applySession(result); onDone(); }
      else setError(ownMessage ? fallback : errorMessage(result, fallback));
    } catch (cause) { setError(failure(cause, t)); }
    finally { setBusy(false); }
  }
  async function send() {
    setBusy(true); setError("");
    try {
      const result = await requestReauthCode(user.email);
      if (result.status === 200) setSent(true);
      else setError(errorMessage(result, t("코드를 보내지 못했어요.", "Could not send a code.")));
    } catch (cause) { setError(failure(cause, t)); }
    finally { setBusy(false); }
  }
  return (
    <div className="reauth">
      <p>{t("계속하려면 본인 확인이 필요해요. 5분 동안 다시 묻지 않아요.", "Confirm it's you to continue. We won't ask again for 5 minutes.")}</p>
      {hasPasskey && passkeysSupported() && !sent && (
        <button type="button" className="auth-passkey" disabled={busy}
          onClick={() => run(passkeyReauth, t("이 계정에 등록된 패스키가 아니에요. 이메일 코드로 확인하세요.", "That passkey isn't registered to this account. Use an email code."), true)}>
          <Fingerprint size={18} aria-hidden="true" />{t("패스키로 확인", "Verify with a passkey")}
        </button>
      )}
      {!sent ? (
        <button type="button" className="auth-secondary" disabled={busy} onClick={send}>
          <Mail size={17} aria-hidden="true" />{t(user.email + "로 확인 코드 받기", "Email a code to " + user.email)}
        </button>
      ) : (
        <form className="auth-form" onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void run(() => confirmReauthCode(code), t("코드가 맞지 않아요.", "That code didn't match."));
        }}>
          <label className="resume-field"><span>{t("메일로 받은 확인 코드", "Code from the email")}</span>
            <input autoFocus required autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={12}
              value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="ABCD-EFGH" className="auth-code" />
          </label>
          <button type="submit" className="action-solid" disabled={busy || !code.trim()}>{t("확인", "Verify")}</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="confirm-actions"><button type="button" onClick={onCancel} disabled={busy}>{t("취소", "Cancel")}</button></div>
    </div>
  );
}

function WithdrawDialog({ user, hasPasskey, onDismiss, onDone, t }: {
  user: AuthUser; hasPasskey: boolean; onDismiss: () => void; onDone: () => void; t: T;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"confirm" | "reauth">("confirm");
  const [clearLocal, setClearLocal] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function withdraw() {
    setBusy(true); setError("");
    try {
      await api<void>("/me", { method: "DELETE" });
      if (clearLocal) await clearLocalData();
      onDone();
      applySession({ status: 401, meta: { is_authenticated: false } });
      router.replace("/auth/login?done=withdrawn");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401 && cause.detail === "reauthentication_required") setStep("reauth");
      else setError(cause instanceof ApiError ? t("탈퇴를 처리하지 못했어요. 잠시 후 다시 시도하세요.", "Could not delete the account. Try again shortly.") : failure(cause, t));
      setBusy(false);
    }
  }
  return (
    <AuthDialog title={step === "confirm" ? t("탈퇴할까요?", "Delete your account?") : t("본인 확인", "Confirm it's you")}
      destructive busy={busy} onDismiss={onDismiss}>
      {step === "confirm" ? <>
        <p>{t("계정과 서버에 저장된 기록을 지우고, 암호화에 쓰던 내 키를 먼저 파기해 백업에서도 되살릴 수 없게 해요. 되돌릴 수 없어요.",
          "We delete your account and server records, destroying your encryption key first so backups can't restore them. This can't be undone.")}</p>
        <p className="withdraw-note">{t("등록한 카드가 있으면 자동 결제를 멈추고 카드 키(빌링키)를 지워요. 카드 번호는 처음부터 토스페이먼츠에만 있고 intro에는 없어요.", "If you saved a card, we stop automatic payments and delete its billing key. Card numbers were only ever held by Toss Payments, never by intro.")}</p>
        <label className="auth-agree withdraw-local">
          <input type="checkbox" checked={clearLocal} onChange={event => setClearLocal(event.target.checked)} disabled={busy} />
          <span>{t("이 브라우저에 저장된 이력서, 첨부 파일, 설정도 함께 지우기", "Also clear the résumé, attachments and settings saved in this browser")}</span>
        </label>
        <p className="withdraw-note">{t("채용 사이트에 이미 입력한 내용은 해당 사이트에서 따로 지워야 해요.", "Answers already written to hiring sites must be removed on those sites.")}</p>
        {error && <p role="alert">{error}</p>}
        <div className="confirm-actions">
          <button type="button" onClick={onDismiss} disabled={busy}>{t("취소", "Cancel")}</button>
          <button type="button" onClick={withdraw} disabled={busy}>{busy ? t("처리 중…", "Working…") : t("탈퇴하기", "Delete account")}</button>
        </div>
      </> : (
        <ReauthStep user={user} hasPasskey={hasPasskey} t={t} onCancel={onDismiss} onDone={() => { setStep("confirm"); void withdraw(); }} />
      )}
    </AuthDialog>
  );
}

/** 새로 만든 복구 코드는 이때 한 번 보여준다. 패스키가 없는 기기에서 로그인할 때 쓴다. */
function RecoveryCodesDialog({ codes, onDismiss, t }: { codes: string[]; onDismiss: () => void; t: T }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  function download() {
    const url = URL.createObjectURL(new Blob([t("intro 복구 코드 (코드마다 한 번만 쓸 수 있어요)", "intro recovery codes (each works once)") + "\n\n" + text + "\n"], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "intro-recovery-codes.txt"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <AuthDialog title={t("복구 코드를 보관하세요", "Save your recovery codes")} busy={false} onDismiss={onDismiss}>
      <p>{t("패스키를 등록한 계정은 이메일 코드로 로그인할 때 한 번 더 확인해요. 패스키가 없는 기기에서는 아래 코드 중 하나를 입력하세요. 코드마다 한 번만 쓸 수 있고, 이 창을 닫으면 다시 보려면 본인 확인이 필요해요.",
        "Accounts with a passkey need one more check after an email code. On a device without the passkey, enter one of these codes. Each works once; viewing them again requires confirming it's you.")}</p>
      <ol className="recovery-codes">{codes.map(code => <li key={code}><code>{code}</code></li>)}</ol>
      <div className="recovery-tools">
        <button type="button" className="auth-secondary" onClick={() => { void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {}); }}>
          <Copy size={16} aria-hidden="true" />{copied ? t("복사했어요", "Copied") : t("복사", "Copy")}</button>
        <button type="button" className="auth-secondary" onClick={download}><Download size={16} aria-hidden="true" />{t("파일로 저장", "Download")}</button>
      </div>
      <div className="confirm-actions"><button type="button" onClick={onDismiss}>{t("보관했어요", "I saved them")}</button></div>
    </AuthDialog>
  );
}

function formatDate(seconds: number | null, t: T) {
  if (!seconds) return t("없음", "never");
  return new Date(seconds * 1000).toLocaleDateString(t("ko-KR", "en-US"), { year: "numeric", month: "short", day: "numeric" });
}

export function AccountSettings() {
  const t = useCopy();
  const router = useRouter();
  const session = useSession();
  const [authenticators, setAuthenticators] = useState<Authenticator[]>([]);
  const passkeys = authenticators.filter(item => item.type === "webauthn");
  const recovery = authenticators.find(item => item.type === "recovery_codes") as (Authenticator & { unused_code_count?: number }) | undefined;
  const [codes, setCodes] = useState<string[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reauthThen, setReauthThen] = useState<null | { retry: () => Promise<void> }>(null);
  const [removing, setRemoving] = useState<Authenticator | null>(null);
  const [unsavedSignOut, setUnsavedSignOut] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const user = session.status === "authenticated" ? session.user : null;

  const load = useCallback(async () => {
    try {
      const result = await listAuthenticators();
      if (result.status === 200) setAuthenticators(result.data as Authenticator[]);
    } catch (cause) { setMessage(failure(cause, t)); }
  }, [t]);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    listAuthenticators().then(result => {
      if (alive && result.status === 200) setAuthenticators(result.data as Authenticator[]);
    }).catch(() => {});
    return () => { alive = false; };
  }, [user]);

  /** 서버가 본인 확인을 요구하면 확인 대화상자를 띄우고, 확인 뒤 같은 작업을 다시 한다. */
  async function guarded(task: () => Promise<AuthResult>, success: string, then?: (result: AuthResult) => Promise<void>) {
    setBusy(true); setMessage("");
    try {
      const result = await task();
      if (needsReauth(result)) { setReauthThen({ retry: () => guarded(task, success, then) }); return; }
      if (result.status === 200) { setMessage(success); await load(); await then?.(result); }
      else setMessage(errorMessage(result, t("요청을 처리하지 못했어요.", "The request failed.")));
    } catch (cause) { setMessage(failure(cause, t)); }
    finally { setBusy(false); }
  }
  async function signOut(force = false) {
    setBusy(true);
    try {
      // 이력서의 마지막 변경이 아직 저장되지 않았다면, 버릴지 한 번 묻는다.
      if (!force && !(await flushAllDocs())) { setUnsavedSignOut(true); return; }
      setUnsavedSignOut(false);
      applySession(await logout());
      setMessage(""); setAuthenticators([]);
      router.replace("/");
    } catch (cause) { setMessage(failure(cause, t)); }
    finally { setBusy(false); }
  }

  const heading = (
    <header className="work-heading"><div><h1>{t("계정", "Account")}</h1>
      <p>{t("로그인 방법을 관리하고 로그아웃하거나 탈퇴할 수 있어요.", "Manage how you sign in, sign out or delete your account.")}</p></div></header>
  );
  if (session.status === "loading") return <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}<p role="status">{t("불러오는 중…", "Loading…")}</p></div>;
  if (session.status === "unavailable") return <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}<UnavailableNotice /></div>;
  if (!user) return (
    <div className="workspace-page settings-page" lang={t("ko", "en")}>{heading}
      <div className="auth-notice"><p>{t("로그인하면 계정을 관리할 수 있어요.", "Sign in to manage your account.")}</p>
        <div className="auth-links">
          <Link href="/auth/login?next=/settings/account" className="action-solid">{t("로그인", "Sign in")}</Link>
          <Link href="/auth/signup?next=/settings/account" className="text-action">{t("회원가입", "Create an account")}</Link>
        </div></div>
    </div>
  );

  const canAddPasskey = passkeysSupported();
  const defaultName = t("이 기기의 패스키", "Passkey on this device");
  return (
    <div className="workspace-page settings-page account-page" lang={t("ko", "en")}>
      {heading}
      <section className="settings-group"><h2>{t("내 정보", "Profile")}</h2><div className="settings-list">
        <div className="setting-row"><div className="account-identity"><UserRound size={20} aria-hidden="true" />
          <div><strong>{user.email}</strong><p>{t("로그인과 확인 코드에 쓰는 이메일이에요.", "Used for sign-in and verification codes.")}</p></div></div>
          <button type="button" className="auth-secondary" onClick={() => void signOut()} disabled={busy}><LogOut size={17} aria-hidden="true" />{t("로그아웃", "Sign out")}</button>
        </div>
        <div className="setting-row"><p>{t("이력서(일본어판 포함)는 계정에 암호화해 저장돼 다른 기기에서도 이어서 쓸 수 있어요. 첨부 파일은 이 브라우저에만 있어요.",
          "Your résumé (including the Japanese version) is saved to your account, encrypted, so you can keep using it on other devices. Attachments stay in this browser only.")}</p></div>
      </div></section>

      <section className="settings-group"><h2>{t("패스키", "Passkeys")}</h2><div className="settings-list">
        {passkeys.map(item => (
          <div className="setting-row" key={item.id}>
            <div className="account-identity"><Fingerprint size={20} aria-hidden="true" />
              <div><strong>{item.name || defaultName}</strong>
                <p>{t("등록 ", "Added ") + formatDate(item.created_at, t)} · {t("마지막 사용 ", "Last used ") + formatDate(item.last_used_at, t)}</p></div></div>
            <button type="button" className="text-action" onClick={() => setRemoving(item)} disabled={busy}>{t("삭제", "Remove")}</button>
          </div>
        ))}
        <div className="setting-row">
          <p>{passkeys.length ? t("패스키가 있으면 코드를 기다리지 않고 지문이나 얼굴로 로그인해요.", "Passkeys let you sign in with your fingerprint or face instead of a code.")
            : t("아직 등록한 패스키가 없어요. 등록하면 지문이나 얼굴로 바로 로그인해요.", "No passkeys yet. Add one to sign in with your fingerprint or face.")}</p>
          {canAddPasskey ? (
            <button type="button" className="auth-secondary" disabled={busy}
              onClick={() => guarded(() => addPasskey(defaultName), t("패스키를 등록했어요.", "Passkey added."), async result => {
                if (!(result.meta as { recovery_codes_generated?: boolean } | undefined)?.recovery_codes_generated) return;
                const view = await getRecoveryCodes();
                if (view.status === 200 && view.data?.unused_codes) setCodes(view.data.unused_codes as string[]);
              })}>
              <Fingerprint size={17} aria-hidden="true" />{t("패스키 등록", "Add a passkey")}</button>
          ) : <p>{t("이 브라우저는 패스키 등록을 지원하지 않아요.", "This browser can't register passkeys.")}</p>}
        </div>
      </div></section>

      {recovery && <section className="settings-group"><h2>{t("복구 코드", "Recovery codes")}</h2><div className="settings-list">
        <div className="setting-row">
          <div className="account-identity"><LifeBuoy size={20} aria-hidden="true" />
            <div><strong>{t("남은 코드 ", "Unused codes: ") + (recovery.unused_code_count ?? 0) + t("개", "")}</strong>
              <p>{t("패스키가 없는 기기에서 이메일 코드로 로그인할 때 쓰는 일회용 코드예요.", "One-time codes for signing in on a device without your passkey.")}</p></div></div>
          <button type="button" className="auth-secondary" disabled={busy}
            onClick={() => guarded(regenerateRecoveryCodes, t("새 복구 코드를 만들었어요. 이전 코드는 더 이상 쓸 수 없어요.", "New recovery codes created. The old ones no longer work."),
              async result => { if (result.data?.unused_codes) setCodes(result.data.unused_codes as string[]); })}>
            <KeyRound size={17} aria-hidden="true" />{t("새로 만들기", "Regenerate")}</button>
        </div>
      </div></section>}

      <section className="settings-group"><h2>{t("탈퇴", "Delete account")}</h2>
        <div className="danger-zone">
          <p>{t("계정과 서버의 기록을 지우고 암호화 키를 파기해요. 되돌릴 수 없어요.", "Deletes your account and server records and destroys your encryption key. This can't be undone.")}</p>
          <button type="button" className="danger-action" onClick={() => setWithdrawing(true)} disabled={busy}><Trash2 size={17} aria-hidden="true" />{t("탈퇴하기", "Delete account")}</button>
        </div>
      </section>
      <p className="settings-status" role="status">{message}</p>

      {unsavedSignOut && <ConfirmationDialog destructive
        title={t("저장하지 않은 변경이 있어요", "You have unsaved changes")}
        description={t("이력서의 마지막 변경을 계정에 저장하지 못했어요. 지금 로그아웃하면 이 변경은 사라져요.",
          "Your last résumé change couldn't be saved to your account. Signing out now discards it.")}
        confirmLabel={t("변경을 버리고 로그아웃", "Discard changes and sign out")}
        onConfirm={() => signOut(true)} onDismiss={() => setUnsavedSignOut(false)}/>}
      {removing && <ConfirmationDialog destructive title={t("패스키를 삭제할까요?", "Remove this passkey?")}
        description={t("‘" + (removing.name || defaultName) + "’로는 더 이상 로그인할 수 없어요. 기기에 남은 패스키는 기기 설정에서 지우세요.",
          "You won't be able to sign in with “" + (removing.name || defaultName) + "”. Remove it from the device settings too.")}
        confirmLabel={t("패스키 삭제", "Remove passkey")}
        onConfirm={() => guarded(() => removePasskeys([removing.id]), t("패스키를 삭제했어요.", "Passkey removed."))}
        onDismiss={() => setRemoving(null)} />}
      {reauthThen && <AuthDialog title={t("본인 확인", "Confirm it's you")} busy={false} onDismiss={() => setReauthThen(null)}>
        <ReauthStep user={user} hasPasskey={passkeys.length > 0} t={t} onCancel={() => setReauthThen(null)}
          onDone={() => { const next = reauthThen; setReauthThen(null); void next.retry(); }} />
      </AuthDialog>}
      {codes && <RecoveryCodesDialog codes={codes} t={t} onDismiss={() => setCodes(null)} />}
      {withdrawing && <WithdrawDialog user={user} hasPasskey={passkeys.length > 0} t={t} onDismiss={() => setWithdrawing(false)}
        onDone={() => { setWithdrawing(false); setMessage(""); setAuthenticators([]); }} />}
    </div>
  );
}
