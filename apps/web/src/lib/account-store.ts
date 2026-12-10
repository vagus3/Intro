"use client";
/**
 * 채용 사이트 계정 표시의 저장소. 로그아웃 상태는 이 브라우저에, 로그인 상태는 계정의 암호화 문서
 * (/vault/bank/accounts)에 둔다. 저장 방식은 doc-store.ts와 doc-sync.ts가 맡는다.
 */
import { createBrowserDocStore, useDocSnapshot } from "./doc-store";
import { readAccounts, serializeAccounts, trackable, type SiteAccount } from "./job-site-accounts";
import { sites, type Site } from "./job-sites";

/** 계정 상태를 기록하는 사이트와 안내만 하는 사이트(회사마다 계정이 다르거나 계정이 없는 곳). */
export const trackedSites: Site[] = sites.filter(trackable);
export const untrackedSites: Site[] = sites.filter(site => !trackable(site));
export const trackedSiteIds: ReadonlySet<string> = new Set(trackedSites.map(site => site.id));

export const accountStore = createBrowserDocStore<SiteAccount[]>({
  localKey: "intro.job-sites.accounts.v1",
  endpoint: "/vault/bank/accounts",
  parse: raw => readAccounts(raw, trackedSiteIds),
  serialize: serializeAccounts,
});

export function useAccountsSnapshot() {
  return useDocSnapshot(accountStore);
}

/** 바뀐 것이 있을 때만 저장한다(같은 배열이면 저장 요청을 만들지 않음). */
export function changeAccounts(update: (current: SiteAccount[]) => SiteAccount[]) {
  const snapshot = accountStore.getSnapshot();
  if (snapshot.status !== "ready") return false;
  const next = update(snapshot.value);
  if (next === snapshot.value) return false;
  accountStore.change(next);
  return true;
}
