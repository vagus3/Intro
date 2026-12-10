"use client";

import { ArrowUpRight, Check, ChevronDown, CircleDashed, Download, LogIn, LogOut, UserCheck } from "lucide-react";
import { useEffect } from "react";
import { changeAccounts, trackedSiteIds, trackedSites, untrackedSites, useAccountsSnapshot } from "@/lib/account-store";
import {
  accountLinks, accountStatus, applyChecks, markOpened, setJoined, summarizeAccounts,
  type AccountCheck, type AccountLink, type AccountStatus, type SiteAccount,
} from "@/lib/job-site-accounts";
import { countries, type Site } from "@/lib/job-sites";
import type { useApplicationTargets } from "./connected-application";
import { useCopy } from "./display-preferences";

type Copy = ReturnType<typeof useCopy>;

/** 확장이 본 로그인 상태를 계정 표시에 옮긴다. 바뀐 것이 없으면 저장하지 않는다. */
export function useAccountSync(checks: AccountCheck[]) {
  const ready = useAccountsSnapshot().status === "ready";
  const key = JSON.stringify(checks);
  useEffect(() => {
    if (!ready) return;
    const latest: AccountCheck[] = JSON.parse(key);
    if (latest.length) changeAccounts(list => applyChecks(list, latest, new Date().toISOString(), trackedSiteIds));
  }, [ready, key]);
}

export function useAccountSummary() {
  const snapshot = useAccountsSnapshot();
  return summarizeAccounts(snapshot.status === "ready" ? snapshot.value : [], trackedSiteIds);
}

function when(value: string, t: Copy) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(t("ko-KR", "en-US"), {month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"}).format(date);
}

function statusText(status: AccountStatus, account: SiteAccount | undefined, t: Copy) {
  const at = account?.checked ? when(account.checked, t) : "";
  switch (status) {
    case "signed-in": return t("로그인 확인됨 · " + at, "Signed in · " + at);
    case "signed-out": return account?.state === "joined"
      ? t("가입함 · 로그아웃 상태 (" + at + ")", "Joined · signed out (" + at + ")")
      : t("로그아웃 상태 (" + at + ")", "Signed out (" + at + ")");
    case "joined": return t("가입함", "Joined");
    case "opened": return t("가입 페이지 열어 봄", "Opened sign-up");
    default: return t("아직 안 함", "Not yet");
  }
}

function StatusIcon({status}: {status: AccountStatus}) {
  if (status === "signed-in") return <UserCheck size={14} aria-hidden="true"/>;
  if (status === "signed-out") return <LogOut size={14} aria-hidden="true"/>;
  if (status === "joined") return <Check size={14} aria-hidden="true"/>;
  return <CircleDashed size={14} aria-hidden="true"/>;
}

function linkLabel(link: AccountLink, t: Copy) {
  if (link.kind === "both") return t("회원가입·로그인", "Sign up or sign in");
  if (link.kind === "signup") return t("회원가입", "Sign up");
  if (link.kind === "login") return t("로그인", "Sign in");
  return t("사이트 열기", "Open site");
}

export function AccountSites({connection, hidden}: {connection: ReturnType<typeof useApplicationTargets>; hidden?: boolean}) {
  const t = useCopy();
  const snapshot = useAccountsSnapshot();
  const ready = snapshot.status === "ready";
  const accounts = ready ? snapshot.value : [];
  const summary = summarizeAccounts(accounts, trackedSiteIds);
  const now = () => new Date().toISOString();

  function row(site: Site) {
    const account = accounts.find(item => item.site === site.id);
    const status = accountStatus(account);
    const joined = account?.state === "joined";
    const links = accountLinks(site);
    const name = t(site.name, site.en);
    const homeOnly = links.length === 1 && links[0].kind === "home";
    const note = t(site.accountNote, site.accountNoteEn);
    return <li key={site.id} className="account-row" aria-labelledby={"account-" + site.id}>
      <div className="account-head">
        <div className="account-site">
          <h4 id={"account-" + site.id}>{name}</h4>
          <span className="account-meta">{t(site.accountName, site.accountNameEn)} · {site.domain}</span>
        </div>
        <span className="account-state" data-status={status}><StatusIcon status={status}/>{statusText(status, account, t)}</span>
      </div>
      {(note || homeOnly) && <p className="account-note">{[note, homeOnly ? t("첫 화면에서 회원가입하거나 로그인하세요.", "Use the sign-up or sign-in button on the home page.") : ""].filter(Boolean).join(" ")}</p>}
      <div className="account-actions">
        {links.map(link => <a key={link.kind} className={"account-button" + ((link.kind === "signup" || link.kind === "both") && !joined ? " primary" : "")}
          href={link.url} target="_blank" rel="noopener noreferrer"
          aria-label={t(name + " " + linkLabel(link, t) + " (새 탭)", linkLabel(link, t) + " on " + name + " (new tab)")}
          onClick={() => changeAccounts(list => markOpened(list, site.id, now()))}>
          {link.kind === "login" ? <LogIn size={15} aria-hidden="true"/> : null}{linkLabel(link, t)}<ArrowUpRight size={15} aria-hidden="true"/>
        </a>)}
        <button type="button" className="account-button account-toggle" aria-pressed={joined} disabled={!ready}
          aria-label={t(name + " 가입했어요", "I joined " + name)}
          onClick={() => changeAccounts(list => setJoined(list, site.id, !joined, now()))}>
          {joined ? <Check size={15} aria-hidden="true"/> : null}{t("가입했어요", "I joined")}
        </button>
      </div>
    </li>;
  }

  return <section className="account-panel" aria-labelledby="accounts-title" hidden={hidden}>
    <div className="account-summary">
      <h2 id="accounts-title">{t("가입·로그인 관리", "Sign-ups and sign-ins")}</h2>
      <p>{t("지원하기 전에 채용 사이트마다 가입하고 로그인해 두세요. 버튼을 누르면 해당 사이트가 새 탭으로 열려요. Intro는 다른 사이트의 아이디·비밀번호를 받지 않고, 가입했는지와 확장이 본 로그인 상태만 기록해요.",
        "Sign up and sign in to each job site before you apply. Each button opens the site in a new tab. Intro never asks for your passwords on other sites; it records only whether you joined and the sign-in state the extension saw.")}</p>
      <ul className="account-counts" aria-label={t("계정 현황", "Account summary")}>
        <li><strong>{summary.joined}</strong>{t("/" + summary.total + "곳 가입", "/" + summary.total + " joined")}</li>
        <li><strong>{summary.signedIn}</strong>{t("곳 로그인 확인", " signed in")}</li>
      </ul>
    </div>
    {!connection.paired && <p className="source-strip account-extension">
      <span>{t("로그인 상태까지 확인하려면 연결 확장 0.11.0이 필요해요. 확장이 없어도 ‘가입했어요’로 직접 표시할 수 있어요.",
        "To check sign-in state, use extension 0.11.0. Without it, mark sites with “I joined”.")}</span>
      <a className="account-button" href="/bridge/intro-form-bridge.zip" download><Download size={15} aria-hidden="true"/>{t("확장 다운로드", "Download extension")}</a>
    </p>}
    {countries.map(country => {
      const list = trackedSites.filter(site => site.country === country.id);
      if (!list.length) return null;
      return <section key={country.id} className="account-group" aria-labelledby={"accounts-" + country.id}>
        <h3 id={"accounts-" + country.id}>{t(country.ko, country.en)}</h3>
        <ul className="account-list">{list.map(row)}</ul>
      </section>;
    })}
    <section className="account-group" aria-labelledby="accounts-other">
      <h3 id="accounts-other">{t("따로 가입하지 않아도 되는 곳", "No site-wide account")}</h3>
      <ul className="account-list">{untrackedSites.map(site => <li key={site.id} className="account-row account-info" aria-labelledby={"account-" + site.id}>
        <div className="account-site"><h4 id={"account-" + site.id}>{t(site.name, site.en)}</h4>
          <span className="account-meta">{site.account === "per-company" ? t("회사마다 계정", "One account per company") : t("계정 없이 지원", "No account needed")}</span></div>
        <p className="account-note">{t(site.accountNote, site.accountNoteEn)}</p>
      </li>)}</ul>
    </section>
    <details className="connection-guide account-guide">
      <summary className="disclosure-trigger account-button">{t("로그인 상태는 어떻게 확인하나요?", "How is sign-in checked?")}<ChevronDown size={16} aria-hidden="true" className="dropdown-chevron"/></summary>
      <ol>
        <li>{t("위 버튼으로 채용 사이트를 열고 가입하거나 로그인하세요.", "Open the job site with the buttons above and sign up or sign in.")}</li>
        <li>{t("그 탭에서 연결 확장 아이콘을 누르세요. 확장은 화면에 ‘로그아웃’ 버튼이 있는지(로그인함) ‘로그인’ 버튼이 보이는지(로그아웃함)만 보고, 페이지 내용은 읽어 오지 않아요.",
          "Click the extension icon on that tab. It only checks whether a “Sign out” button exists (signed in) or a “Sign in” button is visible (signed out); it never copies the page.")}</li>
        <li>{t("Intro 탭에서도 확장 아이콘을 한 번 눌러 연결해 두면, 이 화면에 결과가 표시돼요. 지원서를 연결할 때도 같은 확인을 해요.",
          "Click the extension on this Intro tab too, and the result appears here. The same check runs whenever you connect an application.")}</li>
      </ol>
    </details>
  </section>;
}
