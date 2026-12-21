"use client";

import { Check, Copy, KeyRound, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";

import { ApiError } from "@/lib/api";
import { agentTokens, DAY_CHOICES, docLabel, isWriteScope, SCOPES, tokenStatus, type AgentBackup, type AgentScope, type AgentToken, type CreatedAgentToken } from "@/lib/agent-tokens";
import { formatDay } from "@/lib/billing";
import { AuthDialog, ReauthStep } from "@/components/auth/account-settings";
import { useSession } from "@/components/auth/use-session";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";

type T = ReturnType<typeof useCopy>;
const noSubscribe = () => () => {};
type Draft = { name: string; scopes: AgentScope[]; days: number };

function CreatedBox({ created, onDone, t }: { created: CreatedAgentToken; onDone: () => void; t: T }) {
  const [copied, setCopied] = useState(false);
  return <section className="settings-group agent-created" aria-labelledby="agent-created-title">
    <h2 id="agent-created-title">{t("토큰을 만들었어요", "Token created")}</h2>
    <div className="settings-list"><div className="setting-row">
      <div>
        <p>{t("지금만 볼 수 있어요. 에이전트 설정에 붙여 넣고 이 창을 닫으면 다시 볼 수 없어요. 잃어버리면 폐기하고 새로 만드세요.",
          "You can only see this now. Paste it into your agent's settings; once you close this, it can't be shown again. If you lose it, revoke it and make a new one.")}</p>
        <p><code aria-label={t("토큰", "Token")} data-testid="agent-token-value">{created.token}</code></p>
      </div>
      <div className="agent-created-actions">
        <button type="button" className="auth-secondary" onClick={() => { void navigator.clipboard.writeText(created.token).then(() => setCopied(true)).catch(() => {}); }}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied ? t("복사했어요", "Copied") : t("복사", "Copy")}</button>
        <button type="button" className="action-solid" onClick={onDone}>{t("저장했어요", "I saved it")}</button>
      </div>
    </div></div>
  </section>;
}

function Form({ busy, error, onSubmit, t }: { busy: boolean; error: string; onSubmit: (draft: Draft) => void; t: T }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<AgentScope[]>(["resume:read"]);
  const [days, setDays] = useState<number>(30);
  const [agreed, setAgreed] = useState(false);
  const [writeAgreed, setWriteAgreed] = useState(false);
  const writes = scopes.some(isWriteScope);
  const ready = name.trim().length > 0 && scopes.length > 0 && agreed && (!writes || writeAgreed) && !busy;
  function toggle(id: AgentScope, on: boolean) { setScopes(on ? [...scopes, id] : scopes.filter(scope => scope !== id)); }
  return <form className="auth-form agent-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (ready) onSubmit({ name: name.trim(), scopes, days }); }}>
    <label className="resume-field"><span>{t("이름", "Name")}</span>
      <input name="agent-token-name" value={name} maxLength={60} required autoComplete="off" onChange={event => setName(event.target.value)}
        placeholder={t("예: 내 Claude", "e.g. My Claude")} /></label>
    <fieldset className="agent-scopes"><legend>{t("읽을 수 있는 정보", "What it can read")}</legend>
      {SCOPES.filter(scope => !isWriteScope(scope.id)).map(scope => <label key={scope.id} className="auth-agree">
        <input type="checkbox" name="agent-token-scope" value={scope.id} checked={scopes.includes(scope.id)} onChange={event => toggle(scope.id, event.target.checked)} />
        <span><strong>{t(scope.ko, scope.en)}</strong> — {t(scope.koHelp, scope.enHelp)}</span></label>)}
    </fieldset>
    <fieldset className="agent-scopes"><legend>{t("바꿀 수 있는 정보 (선택)", "What it can change (optional)")}</legend>
      {SCOPES.filter(scope => isWriteScope(scope.id)).map(scope => <label key={scope.id} className="auth-agree">
        <input type="checkbox" name="agent-token-scope" value={scope.id} checked={scopes.includes(scope.id)} onChange={event => toggle(scope.id, event.target.checked)} />
        <span><strong>{t(scope.ko, scope.en)}</strong> — {t(scope.koHelp, scope.enHelp)}</span></label>)}
    </fieldset>
    <label className="resume-field"><span>{t("유효 기간", "Valid for")}</span>
      <select name="agent-token-days" value={days} onChange={event => setDays(Number(event.target.value))}>
        {DAY_CHOICES.map(value => <option key={value} value={value}>{t(`${value}일`, `${value} days`)}</option>)}
      </select></label>
    <label className="auth-agree">
      <input type="checkbox" name="agent-token-agree" checked={agreed} onChange={event => setAgreed(event.target.checked)} />
      <span>{t("고른 범위의 내 정보가 이 토큰을 가진 AI 에이전트에게 전달되는 것을 이해했어요.", "I understand the information I selected is shared with any AI agent that holds this token.")}</span></label>
    {writes && <label className="auth-agree">
      <input type="checkbox" name="agent-token-write-agree" checked={writeAgreed} onChange={event => setWriteAgreed(event.target.checked)} />
      <span>{t("이 토큰을 가진 에이전트가 내 문서를 바꿀 수 있고, 잘못 바꿔도 아래 '에이전트 변경 되돌리기'로 최근 20개까지만 되돌릴 수 있다는 것을 이해했어요.", "I understand an agent holding this token can change my documents, and that I can only undo the latest 20 changes from \"Undo agent changes\" below.")}</span></label>}
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="action-solid" disabled={!ready} data-testid="agent-token-create">
      <KeyRound size={17} aria-hidden="true" />{busy ? t("만드는 중…", "Creating…") : t("토큰 만들기", "Create token")}</button>
  </form>;
}

function Row({ token, english, onRevoke, t }: { token: AgentToken; english: boolean; onRevoke: (token: AgentToken) => void; t: T }) {
  const status = tokenStatus(token);
  const label = { active: t("사용 중", "Active"), expired: t("만료됨", "Expired"), revoked: t("폐기됨", "Revoked") }[status];
  const scopes = token.scopes.map(id => SCOPES.find(scope => scope.id === id)).map(scope => scope ? t(scope.ko, scope.en) : "").filter(Boolean).join(", ");
  return <div className="setting-row" data-status={status}>
    <div>
      <strong>{token.name}</strong> <span className="agent-status">{label}</span>
      <p>{token.client_name ? t(`앱 연결(${token.client_name}) · `, `App connection (${token.client_name}) · `) : ""}{scopes} · <code>{token.prefix}…</code></p>
      <p>{t("만료", "Expires")} {formatDay(token.expires_at, english)} · {token.last_used_at ? t("마지막 사용", "Last used") + " " + formatDay(token.last_used_at, english) : t("아직 쓰지 않았어요", "Not used yet")}</p>
    </div>
    {status === "active" && <button type="button" className="auth-secondary" onClick={() => onRevoke(token)} aria-label={t(`${token.name} 폐기`, `Revoke ${token.name}`)}>
      <Trash2 size={16} aria-hidden="true" />{t("폐기", "Revoke")}</button>}
  </div>;
}

export function AgentAccess() {
  const t = useCopy();
  const english = t("ko", "en") === "en";
  const session = useSession();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const [tokens, setTokens] = useState<AgentToken[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [created, setCreated] = useState<CreatedAgentToken | null>(null);
  const [pending, setPending] = useState<Draft | null>(null);
  const [reauth, setReauth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<AgentToken | null>(null);
  const [backups, setBackups] = useState<AgentBackup[] | null>(null);
  const [restoring, setRestoring] = useState<AgentBackup | null>(null);
  const [restoreReauth, setRestoreReauth] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoreError, setRestoreError] = useState("");
  const [restored, setRestored] = useState(false);

  const load = useCallback(() => agentTokens.list().then(
    list => { setTokens(list); setLoadFailed(false); }, () => setLoadFailed(true)), []);
  useEffect(() => {
    let alive = true;
    agentTokens.list().then(list => { if (alive) { setTokens(list); setLoadFailed(false); } }, () => { if (alive) setLoadFailed(true); });
    agentTokens.backups().then(list => { if (alive) setBackups(list); }, () => { if (alive) setBackups([]); });
    return () => { alive = false; };
  }, []);

  async function restore(backup: AgentBackup) {
    setRestoreError(""); setRestored(false);
    try {
      await agentTokens.restore(backup.id);
      setRestoring(null); setRestored(true);
      setBackups(await agentTokens.backups());
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401 && cause.detail === "reauthentication_required") setRestoreReauth(true);
      else { setRestoring(null); setRestoreError(t("되돌리지 못했어요. 잠시 후 다시 시도하세요.", "Could not undo. Try again shortly.")); }
    }
  }

  async function create(draft: Draft) {
    setBusy(true); setError(""); setPending(draft);
    try {
      setCreated(await agentTokens.create(draft));
      setPending(null);
      await load();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401 && cause.detail === "reauthentication_required") setReauth(true);
      else if (cause instanceof ApiError && cause.status === 409)
        setError(t("직접 만든 유효한 토큰이 이미 10개예요. 안 쓰는 토큰을 폐기한 뒤 다시 만드세요.", "You already have 10 active tokens. Revoke one you don't use, then try again."));
      else setError(t("토큰을 만들지 못했어요. 잠시 후 다시 시도하세요.", "Could not create the token. Try again shortly."));
    } finally { setBusy(false); }
  }

  return <div className="workspace-page settings-page" lang={t("ko", "en")}>
    <header className="work-heading"><div><h1>{t("에이전트 연결", "Agent access")}</h1>
      <p>{t("Claude 같은 AI 에이전트가 내 이력서·보관함·공고를 읽도록 토큰을 만들어요. 원하면 이력서·보관함을 바꾸는 권한도 줄 수 있어요.", "Create tokens so an AI agent such as Claude can read your résumé, bank and postings. You can optionally let it edit your résumé and bank.")}</p></div></header>

    <section className="settings-group"><h2>{t("할 수 있는 일과 없는 일", "What agents can and can't do")}</h2>
      <div className="settings-list"><div className="setting-row"><div>
        <p>{t("토큰으로는 고른 범위만 쓸 수 있어요. 수정 권한은 따로 고르지 않으면 없어요. 지원서 제출, 약관 동의, 결제, 계정 삭제는 에이전트가 할 수 없어요. 토큰은 비밀번호처럼 다루고, 쓰지 않으면 바로 폐기하세요.",
          "A token only works within the scopes you choose, and editing is off unless you pick it. Agents cannot submit applications, accept terms, pay, or delete your account. Treat a token like a password and revoke it when you stop using it.")}</p>
        <p>{t("에이전트에게는 이 주소와 토큰을 알려 주세요: ", "Give your agent this address and the token: ")}<code>{origin}/api/agent/v1</code></p>
        <p>{t("MCP를 지원하는 에이전트(Claude 등)에는 이 주소를 원격 MCP 서버로 등록하세요: ", "For MCP-capable agents such as Claude, register this as a remote MCP server: ")}<code>{origin}/api/agent/mcp</code></p>
      </div></div></div>
    </section>

    {created && <CreatedBox created={created} onDone={() => setCreated(null)} t={t} />}

    <section className="settings-group"><h2>{t("새 토큰", "New token")}</h2>
      <div className="settings-list"><div className="setting-row"><Form busy={busy} error={error} onSubmit={create} t={t} /></div></div></section>

    <section className="settings-group" aria-labelledby="agent-list-title"><h2 id="agent-list-title">{t("내 토큰", "My tokens")}</h2>
      <div className="settings-list">
        {loadFailed && <div className="setting-row"><p role="alert">{t("토큰 목록을 불러오지 못했어요.", "Could not load your tokens.")}</p>
          <button type="button" className="auth-secondary" onClick={() => void load()}>{t("다시 시도", "Try again")}</button></div>}
        {!loadFailed && tokens === null && <div className="setting-row"><p role="status">{t("불러오는 중…", "Loading…")}</p></div>}
        {tokens?.length === 0 && <div className="setting-row"><p>{t("아직 만든 토큰이 없어요.", "You haven't created a token yet.")}</p></div>}
        {tokens?.map(token => <Row key={token.id} token={token} english={english} onRevoke={setRevoking} t={t} />)}
      </div></section>

    <section className="settings-group" aria-labelledby="agent-backup-title"><h2 id="agent-backup-title">{t("에이전트 변경 되돌리기", "Undo agent changes")}</h2>
      <div className="settings-list">
        {restored && <div className="setting-row"><p role="status">{t("되돌렸어요. 되돌리기 전 내용도 목록에 남아 있어요.", "Undone. The content before the undo is kept in the list too.")}</p></div>}
        {restoreError && <div className="setting-row"><p role="alert">{restoreError}</p></div>}
        {backups?.length === 0 && <div className="setting-row"><p>{t("에이전트가 바꾼 내용이 아직 없어요.", "No agent changes yet.")}</p></div>}
        {backups?.map(backup => <div key={backup.id} className="setting-row">
          <div><strong>{docLabel(backup.doc_type, english)}</strong>
            <p>{backup.reason === "restore" ? t("되돌리기 전 내용", "Before an undo") : t(`${backup.token_name || "에이전트"}가 바꾸기 전 내용`, `Before ${backup.token_name || "an agent"} changed it`)} · {formatDay(backup.created_at, english)}</p></div>
          <button type="button" className="auth-secondary" onClick={() => { setRestoring(backup); setConfirmOpen(true); }} aria-label={t(`${docLabel(backup.doc_type, false)} 되돌리기`, `Restore ${docLabel(backup.doc_type, true)}`)}>
            <Undo2 size={16} aria-hidden="true" />{t("되돌리기", "Restore")}</button>
        </div>)}
      </div></section>

    {restoring && confirmOpen && <ConfirmationDialog title={t("이 내용으로 되돌릴까요?", "Restore this content?")}
      description={t("지금 문서가 이 백업으로 바뀌어요. 지금 내용도 백업되므로 다시 되돌릴 수 있어요.", "Your current document is replaced by this backup. The current content is backed up too, so you can undo again.")}
      confirmLabel={t("되돌리기", "Restore")} failureMessage={t("되돌리지 못했어요. 다시 시도하세요.", "Could not restore. Try again.")}
      onConfirm={() => restore(restoring)} onDismiss={() => setConfirmOpen(false)} />}
    {restoreReauth && restoring && session.status === "authenticated" && (
      <AuthDialog title={t("본인 확인", "Confirm it's you")} busy={false} onDismiss={() => { setRestoreReauth(false); setRestoring(null); }}>
        <ReauthStep user={session.user} hasPasskey={false} t={t} onCancel={() => { setRestoreReauth(false); setRestoring(null); }}
          onDone={() => { setRestoreReauth(false); void restore(restoring); }} />
      </AuthDialog>
    )}
    {reauth && session.status === "authenticated" && pending && (
      <AuthDialog title={t("본인 확인", "Confirm it's you")} busy={false} onDismiss={() => { setReauth(false); setPending(null); }}>
        <ReauthStep user={session.user} hasPasskey={false} t={t} onCancel={() => { setReauth(false); setPending(null); }}
          onDone={() => { setReauth(false); void create(pending); }} />
      </AuthDialog>
    )}
    {revoking && <ConfirmationDialog destructive title={t("토큰을 폐기할까요?", "Revoke this token?")}
      description={t(`"${revoking.name}" 토큰을 쓰는 에이전트는 바로 접근할 수 없게 돼요. 되돌릴 수 없어요.`, `Any agent using "${revoking.name}" loses access immediately. This can't be undone.`)}
      confirmLabel={t("폐기", "Revoke")} failureMessage={t("폐기하지 못했어요. 다시 시도하세요.", "Could not revoke. Try again.")}
      onConfirm={async () => { await agentTokens.revoke(revoking.id); await load(); }} onDismiss={() => setRevoking(null)} />}
  </div>;
}
