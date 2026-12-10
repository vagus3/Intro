/**
 * 채용 사이트별 지원서 양식 기준. 서버(apps/api/intro/formspec/site_forms.json)와 같은 표를 쓴다
 * (두 파일이 같은지는 양쪽 테스트가 확인한다). AI 초안은 서버에서 이 표를 프롬프트에 넣고,
 * 화면은 채용 사이트 목록의 '양식 기준'으로 보여 준다.
 * status: verified(공식 문서로 확인) · assumed(확인 전 기본값). 지원서 화면·공고·문항에 적힌 기준이 언제나 우선이다.
 */
import table from "./site-forms.json" with { type: "json" };
import type { CountRule, LimitBasis } from "./text-rules/count.ts";

type Bilingual = { ko: string; en: string };
export type FormStatus = "verified" | "assumed";
export type SiteForm = {
  id: string; title: string; flow: "board" | "mixed" | "ats"; language: "ko" | "ja" | "en";
  name: "full" | "first_last" | "family_given"; status: FormStatus; checked: string | null;
  fields: string[]; verified_fields?: string[]; required?: string[]; files?: string[];
  essay: { basis: LimitBasis; unit: NonNullable<CountRule["unit"]>; newline: NonNullable<CountRule["newline"]>; encoding: NonNullable<CountRule["encoding"]>; status: FormStatus };
  notes: (Bilingual & { status: FormStatus })[];
  sources: { title: string; url: string }[];
};

export const formsUpdated: string = table.updated;
export const siteForms = table.sites as SiteForm[];
const fields = table.fields as Record<string, Bilingual>;
export const flowLabels = table.flows as Record<SiteForm["flow"], Bilingual>;
export const nameLabels = table.names as Record<SiteForm["name"], Bilingual>;
export const statusLabels = table.statuses as Record<FormStatus, Bilingual>;

export function siteForm(id: string | null | undefined): SiteForm | undefined {
  return id ? siteForms.find(form => form.id === id) : undefined;
}

export function fieldLabel(key: string): Bilingual {
  return fields[key] ?? { ko: key, en: key };
}

/** 그 사이트 문항의 분량 세는 기본값. 사이트를 모르면 undefined. */
export function essayRule(id: string | null | undefined): { rule: CountRule; basis: LimitBasis; status: FormStatus } | undefined {
  const form = siteForm(id);
  if (!form) return undefined;
  const { unit, newline, encoding, basis, status } = form.essay;
  return { rule: { unit, newline, encoding }, basis, status };
}

const BASIS: Record<LimitBasis, Bilingual> = {
  with_spaces: { ko: "공백 포함", en: "Spaces included" },
  without_spaces: { ko: "공백 제외", en: "Spaces excluded" },
  bytes: { ko: "바이트", en: "Bytes" },
  words: { ko: "단어 수", en: "Words" },
};

/** "공백 포함, 줄바꿈 1자"처럼 읽을 수 있는 분량 기준. */
export function countingLabel(form: SiteForm): Bilingual {
  const { basis, newline, encoding } = form.essay;
  const line = newline === "crlf" ? { ko: "줄바꿈 2자", en: "line break = 2" } : { ko: "줄바꿈 1자", en: "line break = 1" };
  const bytes = basis === "bytes" ? (encoding === "cp949" ? { ko: ", 한글 2바이트", en: ", 2 bytes per Hangul" } : encoding === "shift_jis" ? { ko: ", Shift_JIS", en: ", Shift_JIS" } : { ko: ", UTF-8", en: ", UTF-8" }) : { ko: "", en: "" };
  return { ko: `${BASIS[basis].ko}, ${line.ko}${bytes.ko}`, en: `${BASIS[basis].en}, ${line.en}${bytes.en}` };
}
