/** 채용 사이트 목록. 같은 JSON을 Chrome 연결 확장도 함께 쓴다(사이트 열기). */
import catalog from "../../public/bridge/job-sites.json";
import type { ConnectedTarget } from "./application-form";

export type Site = (typeof catalog)[number] & {aliases?: string[]};
export type Language = "ko" | "ja";
export const sites: Site[] = catalog;
export const countries = [
  {id:"kr", ko:"한국", en:"Korea"},
  {id:"jp", ko:"일본", en:"Japan"},
] as const;

function matches(host: string, domain: string) {
  return host === domain || host.endsWith("." + domain);
}

export function siteOf(target: Pick<ConnectedTarget, "host" | "siteId">): Site | undefined {
  return sites.find(site => site.id === target.siteId) ??
    sites.find(site => [site.domain, ...(site.aliases ?? [])].some(domain => matches(target.host, domain)));
}

/** 지원서를 쓸 언어. 목록에 없는 사이트는 주소로 짐작한다(.jp → 일본어). */
export function languageOf(target: Pick<ConnectedTarget, "host" | "siteId">): Language {
  const site = siteOf(target);
  if (site) return site.language as Language;
  return /\.jp$/i.test(target.host) ? "ja" : "ko";
}
