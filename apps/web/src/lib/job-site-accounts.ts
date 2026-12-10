/**
 * 채용 사이트 계정 표시. 사이트마다 가입 페이지를 열어 봤는지, 가입했는지, 연결 확장이 마지막으로 본
 * 로그인 상태(in·out)만 다룬다. 다른 사이트의 아이디·비밀번호·쿠키는 받을 칸이 없다.
 * 서버 모양은 apps/api/intro/vault/bank_schemas.py의 AccountIn과 같다.
 */
import type { Site } from "./job-sites.ts";

/** 이미 아는 사이트 id. 화면에서는 account-store.ts의 trackedSiteIds를 넘긴다. */
export type KnownSites = ReadonlySet<string>;

export type AccountKind = "site" | "optional" | "per-company" | "none";
export type AccountState = "opened" | "joined";
export type SessionHint = "" | "in" | "out";
export type SiteAccount = { site: string; state: AccountState; session: SessionHint; checked: string; updated: string };
/** 연결 확장이 채용 사이트 탭에서 본 로그인 상태. status 응답의 accounts에 들어 있다. */
export type AccountCheck = { siteId: string; session: SessionHint; checked: string };
export type AccountStatus = "none" | "opened" | "joined" | "signed-in" | "signed-out";

export const MAX_ACCOUNTS = 50;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

/** 계정 상태를 기록할 수 있는 사이트(사이트 하나에 계정 하나). 회사마다 다르거나 계정이 없는 곳은 안내만 한다. */
export function trackable(site: Pick<Site, "account">) {
  return site.account === "site" || site.account === "optional";
}

function time(value: unknown) {
  return typeof value === "string" && ISO_TIME.test(value) ? value : "";
}

function clean(raw: unknown, known: KnownSites): SiteAccount | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const site = typeof item.site === "string" ? item.site : "";
  if (!known.has(site) || (item.state !== "opened" && item.state !== "joined")) return null;
  const session: SessionHint = item.session === "in" || item.session === "out" ? item.session : "";
  const checked = time(item.checked);
  const updated = time(item.updated);
  if (!updated) return null;
  return { site, state: item.state, session: checked ? session : "", checked: session ? checked : "", updated };
}

export function cleanAccounts(raw: unknown, known: KnownSites): SiteAccount[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: SiteAccount[] = [];
  for (const entry of raw) {
    const account = clean(entry, known);
    if (!account || seen.has(account.site)) continue;
    seen.add(account.site);
    list.push(account);
    if (list.length === MAX_ACCOUNTS) break;
  }
  return list;
}

export function readAccounts(raw: string | null, known: KnownSites): SiteAccount[] {
  try {
    return cleanAccounts(JSON.parse(raw || "{}")?.accounts, known);
  } catch {
    return [];
  }
}

export function serializeAccounts(accounts: SiteAccount[]): string | null {
  return accounts.length ? JSON.stringify({ accounts }) : null;
}

/** 가입·로그인 버튼을 눌렀을 때. 이미 기록이 있으면 그대로 둔다(같은 배열을 돌려준다). */
export function markOpened(list: SiteAccount[], siteId: string, now: string): SiteAccount[] {
  if (list.some(item => item.site === siteId) || list.length >= MAX_ACCOUNTS) return list;
  return [...list, { site: siteId, state: "opened", session: "", checked: "", updated: now }];
}

/** "가입했어요" 표시. 끄면 그 사이트 기록을 지운다(확장이 본 로그인 상태까지). */
export function setJoined(list: SiteAccount[], siteId: string, joined: boolean, now: string): SiteAccount[] {
  const current = list.find(item => item.site === siteId);
  if (!joined) return current ? list.filter(item => item !== current) : list;
  if (current?.state === "joined") return list;
  if (current) return list.map(item => (item === current ? { ...item, state: "joined", updated: now } : item));
  if (list.length >= MAX_ACCOUNTS) return list;
  return [...list, { site: siteId, state: "joined", session: "", checked: "", updated: now }];
}

/**
 * 확장이 본 로그인 상태를 반영한다. 로그인으로 보이면 가입한 것으로 본다. 이미 반영한 확인(같거나 이른
 * 시각)은 건너뛰고, 바뀐 것이 없으면 같은 배열을 돌려준다(저장이 다시 일어나지 않게).
 */
export function applyChecks(list: SiteAccount[], checks: AccountCheck[], now: string, known: KnownSites): SiteAccount[] {
  let next = list;
  for (const check of checks) {
    if (!check || !known.has(check.siteId) || (check.session !== "in" && check.session !== "out")) continue;
    const at = time(check.checked);
    if (!at) continue;
    const current = next.find(item => item.site === check.siteId);
    if (current?.checked && Date.parse(current.checked) >= Date.parse(at)) continue;
    const state: AccountState = check.session === "in" ? "joined" : current?.state ?? "opened";
    const updatedItem: SiteAccount = { site: check.siteId, state, session: check.session, checked: at, updated: now };
    if (current) next = next.map(item => (item === current ? updatedItem : item));
    else if (next.length < MAX_ACCOUNTS) next = [...next, updatedItem];
  }
  return next;
}

export function accountStatus(account: SiteAccount | undefined): AccountStatus {
  if (!account) return "none";
  if (account.session === "in") return "signed-in";
  if (account.session === "out") return "signed-out";
  return account.state === "joined" ? "joined" : "opened";
}

export function summarizeAccounts(list: SiteAccount[], known: KnownSites) {
  const tracked = list.filter(item => known.has(item.site));
  return {
    total: known.size,
    joined: tracked.filter(item => item.state === "joined").length,
    signedIn: tracked.filter(item => item.session === "in").length,
  };
}

export type AccountLink = { kind: "signup" | "login" | "both" | "home"; url: string };

/** 확인한 가입·로그인 주소만 바로 연다. 모르는 쪽은 사이트 첫 화면을 연다. 가입과 로그인이 한 화면이면 버튼 하나. */
export function accountLinks(site: Pick<Site, "home" | "signup" | "login">): AccountLink[] {
  if (!site.signup && !site.login) return site.home ? [{ kind: "home", url: site.home }] : [];
  if (site.signup && site.signup === site.login) return [{ kind: "both", url: site.signup }];
  return [
    { kind: "signup", url: site.signup || site.home },
    { kind: "login", url: site.login || site.home },
  ].filter((link): link is AccountLink => Boolean(link.url)) as AccountLink[];
}
