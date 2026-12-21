"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ApiError } from "@/lib/api";
import { isWriteScope, oauthConsent, SCOPES, type AgentScope, type OAuthClientInfo } from "@/lib/agent-tokens";
import { parseConsentRequest, redirectWith, withState } from "@/lib/oauth-consent";
import { AuthDialog, ReauthStep } from "@/components/auth/account-settings";
import { useSession } from "@/components/auth/use-session";
import { useCopy } from "./display-preferences";

const noSubscribe = () => () => {};

/** 앱(Claude 등)이 보낸 연결 요청에 사용자가 동의하는 화면. 규격이 틀린 요청은 앱으로 돌려보내지 않는다. */
export function OAuthConsent() {
  const t = useCopy();
  const session = useSession();
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const request = parseConsentRequest(search);
  const [info, setInfo] = useState<OAuthClientInfo | null>(null);
  const [unknownApp, setUnknownApp] = useState(false);
  const [picked, setPicked] = useState<AgentScope[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reauth, setReauth] = useState(false);
  const signedIn = session.status === "authenticated";
  const clientId = request?.clientId, redirectUri = request?.redirectUri;

  useEffect(() => {
    if (!signedIn || !clientId || !redirectUri) return;
    let alive = true;
    oauthConsent.client(clientId, redirectUri).then(
      next => { if (alive) setInfo(next); },
      () => { if (alive) setUnknownApp(true); });
    return () => { alive = false; };
  }, [signedIn, clientId, redirectUri]);

  // 읽기 범위는 요청대로 미리 고르고, 쓰기 범위는 직접 체크해야 한다
  const scopes = picked ?? (request?.scopes.filter(scope => !isWriteScope(scope)) ?? []);
  const writes = request?.scopes.filter(isWriteScope) ?? [];

  async function approve() {
    if (!request || scopes.length === 0) return;
    setBusy(true); setError("");
    try {
      const { redirect_to } = await oauthConsent.authorize({
        client_id: request.clientId, redirect_uri: request.redirectUri, scopes, code_challenge: request.codeChallenge, resource: request.resource });
      window.location.assign(withState(redirect_to, request.state));
    } catch (cause) {
      setBusy(false);
      if (cause instanceof ApiError && cause.status === 401 && cause.detail === "reauthentication_required") setReauth(true);
      else setError(t("연결하지 못했어요. 앱으로 돌아가 다시 시도하세요.", "Could not connect. Go back to the app and try again."));
    }
  }

  function deny() {
    if (request) window.location.assign(redirectWith(request.redirectUri, { error: "access_denied", state: request.state }));
  }

  let body;
  if (!request) body = <p role="alert">{t("연결 요청이 올바르지 않아요. 앱에서 다시 시도하세요.", "This connection request is not valid. Try again from the app.")}</p>;
  else if (session.status === "loading") body = <p role="status">{t("불러오는 중…", "Loading…")}</p>;
  else if (session.status === "unavailable") body = <p role="alert">{t("지금은 로그인 상태를 확인할 수 없어요.", "We can't check your sign-in right now.")}</p>;
  else if (session.status === "anonymous") {
    const here = "/oauth/authorize" + search;
    body = <div><p>{t("앱을 연결하려면 먼저 로그인하세요.", "Sign in first to connect the app.")}</p>
      <p><Link className="action-solid" href={"/auth/login?next=" + encodeURIComponent(here)}>{t("로그인", "Sign in")}</Link></p></div>;
  } else if (unknownApp) body = <p role="alert">{t("등록되지 않은 앱이거나 돌아갈 주소가 달라요. 앱에서 다시 시도하세요.", "This app isn't registered or its return address doesn't match. Try again from the app.")}</p>;
  else if (!info) body = <p role="status">{t("불러오는 중…", "Loading…")}</p>;
  else body = <div className="agent-form">
    <p><strong data-testid="oauth-app-name">{info.name}</strong>{t(" 앱이 내 intro 계정에 연결하려고 해요.", " wants to connect to your intro account.")}</p>
    <p>{t(`연결이 끝나면 ${info.redirect_host}로 돌아가요. 앱 이름은 앱이 직접 정한 것이라 intro가 확인한 이름이 아니에요. 내가 시작한 연결이 아니면 거절하세요.`,
      `After connecting you return to ${info.redirect_host}. The app name is chosen by the app and not verified by intro. Decline if you didn't start this.`)}</p>
    <fieldset className="agent-scopes"><legend>{t("허용할 정보", "What to allow")}</legend>
      {SCOPES.filter(scope => request!.scopes.includes(scope.id)).map(scope => {
        const write = isWriteScope(scope.id);
        return <label key={scope.id} className="auth-agree">
          <input type="checkbox" name="oauth-scope" value={scope.id} checked={scopes.includes(scope.id)}
            onChange={event => setPicked(event.target.checked ? [...scopes, scope.id] : scopes.filter(id => id !== scope.id))} />
          <span><strong>{t(scope.ko, scope.en)}</strong> — {t(scope.koHelp, scope.enHelp)}
            {write && <em> {t("직접 체크해야 허용돼요.", "Only allowed if you tick it.")}</em>}</span></label>;
      })}
    </fieldset>
    {writes.length > 0 && <p>{t("수정 권한을 주면 앱이 문서를 바꿀 수 있어요. 바꾸기 전 내용은 설정 > 에이전트 연결에서 최근 20개까지 되돌릴 수 있어요.", "With edit access the app can change your documents. You can undo the latest 20 changes in Settings > Agent access.")}</p>}
    <p>{t("앱은 지원서 제출, 약관 동의, 결제, 계정 삭제를 할 수 없어요. 앱을 30일 넘게 쓰지 않으면 연결이 끊기고, 설정 > 에이전트 연결에서 언제든 폐기할 수 있어요.", "The app can't submit applications, accept terms, pay, or delete your account. The connection ends after 30 days without use, and you can revoke it any time in Settings > Agent access.")}</p>
    {error && <p role="alert">{error}</p>}
    <div className="agent-created-actions">
      <button type="button" className="auth-secondary" onClick={deny} disabled={busy}>{t("거절", "Decline")}</button>
      <button type="button" className="action-solid" onClick={() => void approve()} disabled={busy || scopes.length === 0} data-testid="oauth-approve">
        <ShieldCheck size={17} aria-hidden="true" />{busy ? t("연결 중…", "Connecting…") : t("허용하고 연결", "Allow and connect")}</button>
    </div>
  </div>;

  return <main id="main" className="workspace-page settings-page" lang={t("ko", "en")}>
    <header className="work-heading"><div><h1>{t("앱 연결", "Connect an app")}</h1></div></header>
    <section className="settings-group"><div className="settings-list"><div className="setting-row"><div>{body}</div></div></div></section>
    {reauth && session.status === "authenticated" && (
      <AuthDialog title={t("본인 확인", "Confirm it's you")} busy={false} onDismiss={() => setReauth(false)}>
        <ReauthStep user={session.user} hasPasskey={false} t={t} onCancel={() => setReauth(false)}
          onDone={() => { setReauth(false); void approve(); }} />
      </AuthDialog>
    )}
  </main>;
}
