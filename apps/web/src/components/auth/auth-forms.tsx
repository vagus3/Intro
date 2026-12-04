"use client";

import { Fingerprint, KeyRound, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import {
  AuthUnavailableError, confirmLoginCode, errorMessage, getConfig, isAuthenticated, logout, mfaWithPasskey,
  mfaWithRecoveryCode, nextPath, passkeyLogin,
  passkeysSupported, pendingFlow, providerSignup, redirectToProvider, requestLoginCode, signup, verifyEmail,
  type AuthConfig, type AuthResult, type Provider,
} from "@/lib/auth";
import { useCopy } from "@/components/display-preferences";
import { Wordmark } from "@/components/wordmark";
import { applySession, markUnavailable, useSession } from "./use-session";

/** 주소의 쿼리 값을 읽는다(정적 생성 중에는 null). */
function useQueryParam(name: string) {
  return useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get(name), () => null);
}

const PROVIDER_LABEL: Record<string, [string, string]> = {
  kakao: ["카카오", "Kakao"],
  naver: ["네이버", "Naver"],
  google: ["Google", "Google"],
};

export function AuthShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const t = useCopy();
  return (
    <div className="auth-page" lang={t("ko", "en")}>
      <Link href="/" className="auth-brand" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={24} /></Link>
      <main id="main" className="auth-card">
        <h1>{title}</h1>
        <p className="auth-lead">{description}</p>
        {children}
      </main>
      <nav className="auth-footer" aria-label={t("정책", "Policies")}>
        <Link href="/settings/terms" className="text-action">{t("이용약관", "Terms of use")}</Link>
        <Link href="/settings/privacy" className="text-action">{t("개인정보처리방침", "Privacy policy")}</Link>
      </nav>
    </div>
  );
}

/** 로그인 서버(Django API)에 닿지 않을 때. 정적 배포처럼 API 없이 화면만 열린 경우다. */
export function UnavailableNotice() {
  const t = useCopy();
  return (
    <div className="auth-notice" role="status">
      <p>{t("지금은 로그인 서버에 연결할 수 없어요. 로그인하지 않아도 이력서는 이 브라우저에 저장해 쓸 수 있어요.",
        "The sign-in server is unreachable right now. You can still keep your résumé in this browser without signing in.")}</p>
      <Link href="/dashboard" className="text-action">{t("로그인 없이 계속", "Continue without signing in")}</Link>
    </div>
  );
}

function useAuthConfig() {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  useEffect(() => {
    let alive = true;
    getConfig()
      .then(result => { if (alive && result.status === 200) setConfig(result.data as AuthConfig); })
      .catch(error => { if (error instanceof AuthUnavailableError) markUnavailable(); });
    return () => { alive = false; };
  }, []);
  return config;
}

function SocialButtons({ providers, disabled, verb }: { providers: Provider[]; disabled: boolean; verb: "login" | "signup" }) {
  const t = useCopy();
  if (!providers.length) return null;
  return (
    <div className="auth-social">
      {providers.map(provider => {
        const [ko, en] = PROVIDER_LABEL[provider.id] ?? [provider.name, provider.name];
        return (
          <button key={provider.id} type="button" className={"auth-provider auth-provider-" + provider.id} disabled={disabled}
            onClick={() => redirectToProvider(provider.id, "/auth/login?from=social&next=" + encodeURIComponent(nextPath()))}>
            {verb === "signup" ? t(ko + "로 시작하기", "Continue with " + en) : t(ko + "로 로그인", "Sign in with " + en)}
          </button>
        );
      })}
    </div>
  );
}

function Divider() {
  const t = useCopy();
  return <p className="auth-divider"><span>{t("또는 이메일로", "or with email")}</span></p>;
}

function EmailStep({ label, action, busy, disabled, email, setEmail, onSubmit }: {
  label: string; action: string; busy: boolean; disabled: boolean; email: string;
  setEmail: (value: string) => void; onSubmit: () => void;
}) {
  return (
    <form className="auth-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit(); }}>
      <label className="resume-field"><span>{label}</span>
        <input type="email" required autoComplete="email webauthn" inputMode="email" value={email} disabled={disabled}
          onChange={event => setEmail(event.target.value)} placeholder="name@example.com" />
      </label>
      <button type="submit" className="action-solid" disabled={busy || disabled || !email.trim()}><Mail size={17} aria-hidden="true" />{action}</button>
    </form>
  );
}

function CodeStep({ email, busy, action, onSubmit, onBack }: {
  email: string; busy: boolean; action: string; onSubmit: (code: string) => void; onBack: () => void;
}) {
  const t = useCopy();
  const [code, setCode] = useState("");
  return (
    <form className="auth-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit(code); }}>
      <p className="auth-sent">{t(email + "로 확인 코드를 보냈어요. 메일에 적힌 코드를 입력하세요.",
        "We sent a code to " + email + ". Enter the code from the email.")}</p>
      <label className="resume-field"><span>{t("확인 코드", "Verification code")}</span>
        <input autoFocus required autoComplete="one-time-code" inputMode="text" autoCapitalize="characters" spellCheck={false}
          maxLength={12} value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="ABCD-EFGH" className="auth-code" />
      </label>
      <button type="submit" className="action-solid" disabled={busy || !code.trim()}><KeyRound size={17} aria-hidden="true" />{action}</button>
      <button type="button" className="text-action auth-back" onClick={onBack} disabled={busy}>{t("이메일 다시 입력", "Use a different email")}</button>
    </form>
  );
}

function SignedIn() {
  const t = useCopy();
  const session = useSession();
  if (session.status !== "authenticated") return null;
  return (
    <div className="auth-notice" role="status">
      <p>{t(session.user.email + "로 로그인돼 있어요.", "You are signed in as " + session.user.email + ".")}</p>
      <div className="auth-links">
        <Link href="/dashboard" className="text-action">{t("작업실로", "Go to workspace")}</Link>
        <Link href="/settings/account" className="text-action">{t("계정 관리", "Manage account")}</Link>
      </div>
    </div>
  );
}

/** 패스키를 등록한 계정의 2차 확인: 패스키 또는 복구 코드. */
function MfaStep({ busy, onPasskey, onCode, onRestart }: {
  busy: boolean; onPasskey: () => void; onCode: (code: string) => void; onRestart: () => void;
}) {
  const t = useCopy();
  const [code, setCode] = useState("");
  return (
    <div className="auth-form">
      <p className="auth-sent">{t("패스키를 등록한 계정이라 한 번 더 확인해요. 이 기기에 패스키가 없으면 보관해 둔 복구 코드를 입력하세요.",
        "This account has a passkey, so we need one more check. If this device doesn't have it, enter a saved recovery code.")}</p>
      {passkeysSupported() && (
        <button type="button" className="auth-passkey" onClick={onPasskey} disabled={busy}>
          <Fingerprint size={19} aria-hidden="true" />{t("패스키로 확인", "Verify with a passkey")}
        </button>
      )}
      <form className="auth-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onCode(code); }}>
        <label className="resume-field"><span>{t("복구 코드", "Recovery code")}</span>
          <input autoComplete="one-time-code" inputMode="numeric" spellCheck={false} autoCapitalize="none" maxLength={32} value={code}
            onChange={event => setCode(event.target.value)} className="auth-code" />
        </label>
        <button type="submit" className="auth-secondary" disabled={busy || !code.trim()}><KeyRound size={17} aria-hidden="true" />{t("복구 코드로 확인", "Use recovery code")}</button>
      </form>
      <button type="button" className="text-action auth-back" onClick={onRestart} disabled={busy}>{t("처음부터 다시 로그인", "Start over")}</button>
    </div>
  );
}

/** 로그인을 마치고 이동한다. Next 16은 방문한 화면의 상태를 보존하므로 단계를 먼저 처음으로 되돌린다. */
function useFinish(reset: () => void) {
  const router = useRouter();
  return (result: AuthResult) => {
    reset();
    applySession(result);
    router.replace(nextPath());
  };
}

export function LoginForm() {
  const t = useCopy();
  const session = useSession();
  const config = useAuthConfig();
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code" | "mfa">("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const finish = useFinish(() => { setStep("email"); setError(""); });
  const withdrawn = useQueryParam("done") === "withdrawn";
  const fromSocial = useQueryParam("from") === "social";
  const unavailable = session.status === "unavailable";
  const canPasskey = Boolean(config?.mfa?.passkey_login_enabled) && passkeysSupported();
  // 소셜 로그인에서 돌아왔는데 2차 확인이 남아 있으면 그 단계부터 보여준다.
  const pendingMfa = session.status === "anonymous" && pendingFlow(session.result)?.id === "mfa_authenticate";
  const current = pendingMfa ? "mfa" : step;
  useEffect(() => {
    if (fromSocial && session.status === "authenticated") router.replace(nextPath());
  }, [fromSocial, session.status, router]);
  function afterFirstFactor(result: AuthResult, fallback: string) {
    if (isAuthenticated(result)) finish(result);
    else if (pendingFlow(result)?.id === "mfa_authenticate") { applySession(result); setStep("mfa"); }
    else setError(errorMessage(result, fallback));
  }

  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); }
    catch (cause) {
      if (cause instanceof AuthUnavailableError) markUnavailable();
      else if (cause instanceof DOMException || (cause instanceof Error && cause.message === "passkey_cancelled"))
        setError(t("패스키 확인을 취소했어요.", "Passkey sign-in was cancelled."));
      else setError(t("요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.", "Something went wrong. Try again shortly."));
    } finally { setBusy(false); }
  }
  const requestCode = () => run(async () => {
    const result = await requestLoginCode(email.trim());
    if (pendingFlow(result)?.id === "login_by_code") setStep("code");
    else setError(errorMessage(result, t("코드를 보내지 못했어요.", "Could not send a code.")));
  });
  const confirm = (code: string) => run(async () => {
    afterFirstFactor(await confirmLoginCode(code), t("코드가 맞지 않아요. 메일을 다시 확인하세요.", "That code didn't match. Check the email again."));
  });
  const secondPasskey = () => run(async () => {
    const result = await mfaWithPasskey();
    if (isAuthenticated(result)) finish(result);
    else setError(t("이 계정에 등록된 패스키가 아니에요. 복구 코드를 입력하세요.", "That passkey isn't registered to this account. Enter a recovery code."));
  });
  const secondCode = (code: string) => run(async () => {
    const result = await mfaWithRecoveryCode(code);
    if (isAuthenticated(result)) finish(result);
    else setError(errorMessage(result, t("복구 코드가 맞지 않아요.", "That recovery code didn't match.")));
  });
  const restart = () => run(async () => { applySession(await logout()); setStep("email"); });
  const withPasskey = () => run(async () => {
    const result = await passkeyLogin();
    if (isAuthenticated(result)) finish(result);
    // 서버 메시지("올바르지 않은 코드")는 패스키에 맞지 않아 직접 안내한다.
    else setError(t("이 패스키로는 로그인할 수 없어요. 삭제했거나 탈퇴한 계정의 패스키일 수 있어요. 이메일 코드로 로그인하세요.",
      "This passkey can't sign you in. It may belong to a removed passkey or deleted account. Use an email code."));
  });

  return (
    <AuthShell title={t("로그인", "Sign in")}
      description={t("비밀번호 없이 이메일로 받은 코드, 패스키, 소셜 계정으로 로그인해요.", "Sign in without a password using an email code, a passkey or a social account.")}>
      {withdrawn && <p className="auth-notice" role="status">{t("탈퇴를 마쳤어요. 계정과 서버에 있던 기록을 모두 지웠어요.", "Your account and its server records have been deleted.")}</p>}
      {unavailable && <UnavailableNotice />}
      <SignedIn />
      {canPasskey && current === "email" && (
        <button type="button" className="auth-passkey" onClick={withPasskey} disabled={busy || unavailable}>
          <Fingerprint size={19} aria-hidden="true" />{t("패스키로 로그인", "Sign in with a passkey")}
        </button>
      )}
      {current === "email" && <SocialButtons providers={config?.socialaccount?.providers ?? []} disabled={busy || unavailable} verb="login" />}
      {current === "email" && (canPasskey || Boolean(config?.socialaccount?.providers.length)) && <Divider />}
      {current === "mfa" ? (
        <MfaStep busy={busy} onPasskey={secondPasskey} onCode={secondCode} onRestart={restart} />
      ) : current === "email" ? (
        <EmailStep label={t("이메일", "Email")} action={t("로그인 코드 받기", "Email me a code")} busy={busy} disabled={unavailable}
          email={email} setEmail={setEmail} onSubmit={requestCode} />
      ) : (
        <CodeStep email={email} busy={busy} action={t("로그인", "Sign in")} onSubmit={confirm} onBack={() => { setStep("email"); setError(""); }} />
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="auth-switch">{t("처음이세요?", "New to intro?")} <Link href="/auth/signup" className="text-action">{t("회원가입", "Create an account")}</Link></p>
    </AuthShell>
  );
}

export function SignupForm() {
  const t = useCopy();
  const session = useSession();
  const config = useAuthConfig();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const finish = useFinish(() => { setStep("email"); setError(""); setEmail(""); });
  const unavailable = session.status === "unavailable";
  // 소셜 로그인에서 이메일을 받지 못해 가입을 마치지 못한 경우(예: 카카오 이메일 미동의)
  const providerFlow = session.status === "anonymous" ? (session.result.data?.flows ?? []).find(
    (flow: { id: string; is_pending?: boolean }) => flow.id === "provider_signup" && flow.is_pending) : undefined;
  const closed = config ? !config.account.is_open_for_signup : false;

  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); }
    catch (cause) {
      if (cause instanceof AuthUnavailableError) markUnavailable();
      else setError(t("요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.", "Something went wrong. Try again shortly."));
    } finally { setBusy(false); }
  }
  const start = () => run(async () => {
    const result = providerFlow ? await providerSignup(email.trim()) : await signup(email.trim());
    if (isAuthenticated(result)) return finish(result);
    if (pendingFlow(result)?.id === "verify_email") setStep("code");
    else setError(errorMessage(result, t("가입을 시작하지 못했어요.", "Could not start sign-up.")));
  });
  const confirm = (code: string) => run(async () => {
    const result = await verifyEmail(code);
    if (isAuthenticated(result)) finish(result);
    else setError(errorMessage(result, t("코드가 맞지 않아요. 메일을 다시 확인하세요.", "That code didn't match. Check the email again.")));
  });

  const agreement = (
    <label className="auth-agree">
      <input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} />
      <span>{t("(필수) ", "(Required) ")}<Link href="/settings/terms" className="text-action">{t("이용약관", "Terms of use")}</Link>
        {t("과 ", " and ")}<Link href="/settings/privacy" className="text-action">{t("개인정보처리방침", "Privacy policy")}</Link>
        {t("을 확인했고 이메일 주소 수집에 동의해요.", ": I agree to the collection of my email address.")}</span>
    </label>
  );

  return (
    <AuthShell title={providerFlow ? t("가입 마무리", "Finish signing up") : t("회원가입", "Create an account")}
      description={providerFlow
        ? t((providerFlow.provider?.name ?? "") + " 계정에서 이메일을 받지 못했어요. 로그인과 알림에 쓸 이메일을 입력하세요.",
          "We didn't receive an email from " + (providerFlow.provider?.name ?? "the provider") + ". Enter the email to use for sign-in.")
        : t("비밀번호는 만들지 않아요. 이메일로 받은 코드로 가입하고, 가입한 뒤 계정 관리에서 패스키를 등록할 수 있어요.",
          "No password needed. Sign up with an emailed code, then add a passkey from account settings.")}>
      {unavailable && <UnavailableNotice />}
      <SignedIn />
      {closed && <p className="auth-notice" role="status">{t("지금은 새 가입을 받지 않아요.", "Sign-up is closed right now.")}</p>}
      {step === "email" && !providerFlow && agreement}
      {step === "email" && !providerFlow && (
        <SocialButtons providers={config?.socialaccount?.providers ?? []} disabled={busy || unavailable || closed || !agreed} verb="signup" />
      )}
      {step === "email" && !providerFlow && Boolean(config?.socialaccount?.providers.length) && <Divider />}
      {step === "email" ? (
        <EmailStep label={t("이메일", "Email")} action={t("확인 코드 받기", "Email me a code")} busy={busy || (!providerFlow && !agreed)}
          disabled={unavailable || closed} email={email} setEmail={setEmail} onSubmit={start} />
      ) : (
        <CodeStep email={email} busy={busy} action={t("가입 완료", "Finish sign-up")} onSubmit={confirm} onBack={() => { setStep("email"); setError(""); }} />
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="auth-switch">{t("이미 계정이 있나요?", "Already have an account?")} <Link href="/auth/login" className="text-action">{t("로그인", "Sign in")}</Link></p>
    </AuthShell>
  );
}

export function SocialError() {
  const t = useCopy();
  const reason = useQueryParam("error") || "";
  return (
    <AuthShell title={t("소셜 로그인을 마치지 못했어요", "Social sign-in didn't finish")}
      description={reason === "cancelled"
        ? t("로그인을 취소했어요. 다시 시도하거나 이메일 코드로 로그인하세요.", "You cancelled sign-in. Try again or use an email code.")
        : t("제공자에서 로그인 정보를 받지 못했어요. 다시 시도하거나 이메일 코드로 로그인하세요.", "We couldn't get your sign-in details from the provider. Try again or use an email code.")}>
      <Link href="/auth/login" className="action-solid">{t("로그인으로 돌아가기", "Back to sign in")}</Link>
    </AuthShell>
  );
}
