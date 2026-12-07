/** 채용 사이트 목록. 같은 JSON을 Chrome 연결 확장도 함께 쓴다(사이트 열기). */
import catalog from "../../public/bridge/job-sites.json";
import type { ConnectedTarget } from "./application-form";

export type Site = (typeof catalog)[number] & {aliases?: string[]};
export type Language = "ko" | "ja" | "en";
export const sites: Site[] = catalog;
export const countries = [
  {id:"kr", ko:"한국", en:"Korea"},
  {id:"jp", ko:"일본", en:"Japan"},
  {id:"global", ko:"해외·글로벌", en:"Global"},
] as const;

function matches(host: string, domain: string) {
  return host === domain || host.endsWith("." + domain);
}

export function siteOf(target: Pick<ConnectedTarget, "host" | "siteId">): Site | undefined {
  return sites.find(site => site.id === target.siteId) ??
    sites.find(site => [site.domain, ...(site.aliases ?? [])].some(domain => matches(target.host, domain)));
}

/** 공고 제목이 영어인지. 라틴 문자가 한글·일본어 글자보다 훨씬 많으면 영어로 본다(사이트 이름 뒤 꼬리표는 상관없음). */
export function englishTitle(title: string) {
  const latin = (title.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (title.match(/[가-힣぀-ヿ一-鿿]/g) ?? []).length;
  return latin >= 8 && cjk * 4 < latin;
}

/**
 * 지원서를 쓸 언어(사용자가 고르지 않았을 때). 순서: 사이트 목록의 언어가 ja·en → 공고 제목이 영어 →
 * 양식 라벨 언어(detected) → 사이트 목록 언어 → 주소(.jp → 일본어) → 한국어.
 */
export function languageOf(target: Pick<ConnectedTarget, "host" | "siteId"> & {title?: string}, detected = ""): Language {
  const site = siteOf(target);
  if (site && site.language !== "ko") return site.language as Language;
  if (target.title && englishTitle(target.title)) return "en";
  if (detected === "ja" || detected === "en" || detected === "ko") return detected;
  if (site) return site.language as Language;
  return /\.jp$/i.test(target.host) ? "ja" : "ko";
}
