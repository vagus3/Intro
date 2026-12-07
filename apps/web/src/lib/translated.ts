/**
 * 번역판 이력서(한국어 원본의 일본어판·영문판).
 *
 * - 구조(경험 추가·삭제, 링크, 첨부)는 한국어 원본을 따르고, 글만 대상 언어로 따로 둔다.
 * - 항목마다 번역·편집할 때의 원문 지문(fingerprint)을 기록해, 원본이 바뀐 항목을 찾아낸다.
 * - 일본어판의 이름 두 칸(氏名·フリガナ)은 서버로 보내지 않고 이 기기에서 가타카나로 제안한다.
 * - 영문판은 이름을 번역하지 않는다. 인적 사항의 영문 성·이름을 쓰고, 비어 있으면 이 기기에서 로마자로 제안한다.
 * - 생년월일·휴대폰 번호·이메일·주소 같은 인적 사항은 번역하지 않고 한국어 원본 값을 그대로 쓴다(localize).
 * 로그인 전에는 브라우저 저장소(intro.resume.ja.v1 / intro.resume.en.v1)에, 로그인하면 계정의 암호화 문서에 둔다.
 */
import { empty, type Profile } from "./resume.ts";
import { hasEntry, type Entry, type EntryText, type ResumeRecord } from "./experiences.ts";
import { romanizeName } from "./romanize.ts";

export type Target = "ja" | "en";
export const targets: Target[] = ["ja", "en"];
export const storageKeys: Record<Target, string> = {ja:"intro.resume.ja.v1", en:"intro.resume.en.v1"};

export type TranslatedProfileKey = "body" | "motivation" | "school" | "major" | "name" | "kana";
export type TranslatedVersion = {
  profile: Partial<Record<TranslatedProfileKey, string>>;
  entries: Record<string, Partial<Record<EntryText, string>>>;
  sources: Record<string, string>;
};
export type TranslationKind = "prose" | "short";
export type FieldState = "current" | "stale" | "missing" | "empty";
export type TranslationField = {
  path: string;
  text: string;
  kind: TranslationKind;
  section: "introduction" | "contact" | "education" | "career" | "project";
  label: readonly [string, string];
  entry?: Entry;
};

export const emptyVersion: TranslatedVersion = {profile:{}, entries:{}, sources:{}};
/** 이력서가 비어 있을 때 예시 양식을 체험하는 가상의 프로필. */
export const samples: Record<Target, Profile> = {
  ja: {
    ...empty,
    name:"キム ジウォン", kana:"キム ジウォン", school:"ハンビッ大学", major:"コンピュータ工学科",
    company:"ガオン物流", role:"フロントエンドインターン",
    action:"配車ダッシュボードに仮想スクロールを導入しました。", result:"初期表示時間を4.2秒から1.6秒に短縮しました。",
    motivation:"現場の待ち時間を減らすサービスの開発に貢献したいと考えています。",
    body:"ユーザーの待ち時間を減らすフロントエンドエンジニアです。配車ダッシュボードの表示性能を改善しました。",
  },
  en: {
    ...empty,
    name:"Jiwon Kim", nameEnGiven:"Jiwon", nameEnFamily:"Kim", school:"Hanbit University", major:"Computer Engineering",
    company:"Gaon Logistics", role:"Frontend Intern",
    action:"Introduced virtual scrolling to the dispatch dashboard.", result:"Reduced initial load time from 4.2s to 1.6s.",
    motivation:"I want to build services that cut waiting time for people on the ground.",
    body:"Frontend engineer focused on reducing user wait times. Improved the rendering performance of a dispatch dashboard.",
  },
};
const profileKeys: TranslatedProfileKey[] = ["body", "motivation", "school", "major", "name", "kana"];
const entryKeys: EntryText[] = ["title", "role", "period", "action", "result"];

/** FNV-1a 32비트. 원본이 바뀌었는지만 알면 되므로 원문을 저장하지 않고 지문만 남긴다. */
export function fingerprint(text: string) {
  let hash = 0x811c9dc5;
  const value = text.trim();
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function parseVersion(raw: string | null): TranslatedVersion {
  if (!raw) return emptyVersion;
  try {
    const stored = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return emptyVersion;
    const version: TranslatedVersion = {profile:{}, entries:{}, sources:{}};
    for (const key of profileKeys) if (typeof stored.profile?.[key] === "string") version.profile[key] = stored.profile[key];
    for (const [id, item] of Object.entries(stored.entries ?? {})) {
      if (!item || typeof item !== "object") continue;
      const entry: Partial<Record<EntryText, string>> = {};
      for (const key of entryKeys) if (typeof (item as Record<string, unknown>)[key] === "string") entry[key] = (item as Record<string, string>)[key];
      version.entries[id] = entry;
    }
    for (const [path, value] of Object.entries(stored.sources ?? {})) if (typeof value === "string") version.sources[path] = value;
    return version;
  } catch { return emptyVersion; }
}

export function serializeVersion(version: TranslatedVersion): string | null {
  const used = Object.values(version.profile).some(value => value?.trim()) ||
    Object.values(version.entries).some(entry => Object.values(entry).some(value => value?.trim()));
  return used ? JSON.stringify(version) : null;
}

const sectionLabels = {
  body: ["자기소개", "Personal statement"], motivation: ["지원 동기", "Motivation"],
  school: ["학교명", "School"], major: ["전공", "Major"],
  name: ["이름(일본어 표기)", "Name in Japanese"], kana: ["이름 읽기(フリガナ)", "Name reading (furigana)"],
} as const;
const entryLabels = {
  career: {title:["회사·기관명", "Employer"], role:["직무·직책", "Job title"], period:["활동 기간", "Period"], action:["담당 업무", "Responsibilities"], result:["주요 성과", "Achievements"]},
  project: {title:["프로젝트·활동명", "Project or activity name"], role:["맡은 역할", "Your role"], period:["활동 기간", "Period"], action:["담당 업무", "Responsibilities"], result:["주요 성과", "Achievements"]},
} as const;

/** 번역판에 대응하는 원문 항목. 일본어판의 이름 두 칸 원문은 한국어 이름이다. 영문판에는 이름 칸이 없다. */
export function translationFields(record: ResumeRecord, version: TranslatedVersion = emptyVersion, target: Target = "ja"): TranslationField[] {
  const {profile} = record;
  const fields: TranslationField[] = [
    {path:"profile.body", text:profile.body, kind:"prose", section:"introduction", label:sectionLabels.body},
    {path:"profile.motivation", text:profile.motivation, kind:"prose", section:"introduction", label:sectionLabels.motivation},
    ...(target === "ja" ? [
      {path:"profile.name", text:profile.name, kind:"short", section:"contact", label:sectionLabels.name},
      {path:"profile.kana", text:profile.name, kind:"short", section:"contact", label:sectionLabels.kana},
    ] satisfies TranslationField[] : []),
    {path:"profile.school", text:profile.school, kind:"short", section:"education", label:sectionLabels.school},
    {path:"profile.major", text:profile.major, kind:"short", section:"education", label:sectionLabels.major},
  ];
  for (const entry of record.entries) {
    const translated = version.entries[entry.id];
    if (!hasEntry(entry) && !Object.values(translated ?? {}).some(value => value?.trim())) continue;
    for (const key of entryKeys) fields.push({
      path:"entry." + entry.id + "." + key, text:entry[key], entry, section:entry.kind,
      kind:key === "action" || key === "result" ? "prose" : "short", label:entryLabels[entry.kind][key],
    });
  }
  return fields;
}

export function translatedValue(version: TranslatedVersion, path: string) {
  const [scope, id, key] = path.split(".");
  if (scope === "profile") return version.profile[id as TranslatedProfileKey] ?? "";
  return version.entries[id]?.[key as EntryText] ?? "";
}

/** 번역판 칸 하나를 바꾸고, 그때의 원문 지문을 함께 기록한다(직접 고친 칸도 '최신'으로 본다). */
export function setTranslated(version: TranslatedVersion, path: string, value: string, sourceText: string): TranslatedVersion {
  const [scope, id, key] = path.split(".");
  const sources = {...version.sources, [path]:fingerprint(sourceText)};
  if (scope === "profile") return {...version, profile:{...version.profile, [id]:value}, sources};
  return {...version, entries:{...version.entries, [id]:{...version.entries[id], [key]:value}}, sources};
}

export function fieldState(field: TranslationField, version: TranslatedVersion): FieldState {
  const translated = translatedValue(version, field.path).trim();
  if (!field.text.trim()) return translated ? "current" : "empty";
  if (!translated) return "missing";
  return version.sources[field.path] === fingerprint(field.text) ? "current" : "stale";
}

export function summarize(record: ResumeRecord, version: TranslatedVersion, target: Target = "ja") {
  const fields = translationFields(record, version, target);
  const states = fields.map(field => fieldState(field, version));
  const count = (state: FieldState) => states.filter(item => item === state).length;
  return {
    fields, states,
    current:count("current"), stale:count("stale"), missing:count("missing"),
    pending:fields.filter((_, index) => states[index] === "stale" || states[index] === "missing"),
  };
}

/** 영문 성·이름. 인적 사항에 적은 값을 쓰고, 둘 다 비었으면 한글 이름에서 로마자로 제안한다. */
export function englishName(profile: Pick<Profile, "name" | "nameEnGiven" | "nameEnFamily">) {
  const given = profile.nameEnGiven.trim(), family = profile.nameEnFamily.trim();
  if (given || family) return {given, family, suggested:false};
  const roman = romanizeName(profile.name);
  return roman ? {given:roman.given, family:roman.family, suggested:true} : {given:"", family:"", suggested:false};
}

/**
 * 번역판 지원서에 넣을 이력서. 연락처·링크는 원본을 그대로 쓰고, 번역이 없는 글 칸은 비워 둔다.
 * 영문판의 이름은 "Jiwon Kim"(이름 성) 순서이고, 성·이름 칸은 nameEnGiven/nameEnFamily로 채운다.
 */
export function localize(record: ResumeRecord, version: TranslatedVersion, target: Target = "ja"): ResumeRecord {
  const entries = record.entries.map(entry => {
    const translated = version.entries[entry.id] ?? {};
    return {...entry, title:translated.title ?? "", role:translated.role ?? "", period:translated.period ?? "",
      action:translated.action ?? "", result:translated.result ?? ""};
  });
  const career = entries.find(entry => entry.kind === "career");
  const own = version.profile;
  const english = target === "en" ? englishName(record.profile) : null;
  const profile: Profile = {
    ...record.profile,
    body:own.body ?? "", motivation:own.motivation ?? "", school:own.school ?? "", major:own.major ?? "",
    name:english ? [english.given, english.family].filter(Boolean).join(" ") : own.name ?? "",
    kana:english ? "" : own.kana ?? "",
    ...(english ? {nameEnGiven:english.given, nameEnFamily:english.family} : {}),
    company:career?.title ?? "", role:career?.role ?? "", action:career?.action ?? "", result:career?.result ?? "",
    period:career?.period ?? "", project:"",
  };
  return {profile, entries};
}
