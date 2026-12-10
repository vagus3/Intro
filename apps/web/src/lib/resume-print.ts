/**
 * 이력서 PDF(인쇄용 A4 문서)에 넣을 내용을 만든다. 순수 모듈이다(노드 테스트 대상).
 *
 * - PDF는 브라우저의 인쇄 → 'PDF로 저장'으로 만든다. 글꼴(IBM Plex Sans KR)이 그대로 들어가 한국어가 깨지지 않고,
 *   글을 고를 수 있어 채용 시스템(ATS)도 읽는다. 서버로 보내지 않는다.
 * - 생년월일·상세 주소처럼 민감한 칸은 기본으로 빼고, 사용자가 켤 때만 넣는다.
 * - 한국어 원본 말고 일본어판·영문판(localize)으로도 만든다. 보관함 활동·강점은 번역판이 없어 한국어에만 넣는다.
 */
import { fullAddress, residence, type Profile } from "./resume.ts";
import { hasEntry, validURL, type Entry, type ResumeRecord } from "./experiences.ts";
import type { SkillLevel, VaultItem } from "./vault-items.ts";

export type PrintLang = "ko" | "ja" | "en";
export type PrintOptions = {
  lang: PrintLang;
  /** 휴대폰·이메일 */
  contact: boolean;
  birthDate: boolean;
  /** none: 넣지 않음, residence: 시·도 시·군·구, full: 상세 주소까지 */
  address: "none" | "residence" | "full";
  /** 자기소개(자기소개서 본문) */
  intro: boolean;
  motivation: boolean;
  /** 보관함의 기술 스택(모든 언어)·활동·강점(한국어만) */
  library: boolean;
};

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  lang: "ko",
  contact: true,
  birthDate: false,
  address: "residence",
  intro: true,
  motivation: false,
  library: true,
};

export type PrintEntry = { id: string; title: string; role: string; period: string; lines: string[]; links: string[] };
export type PrintDocument = {
  lang: PrintLang;
  name: string;
  /** 이름 아래 줄: 일본어판은 フリガナ, 한국어판은 영문 이름 */
  subName: string;
  contact: Array<{ label: string; value: string }>;
  intro: string;
  education: { school: string; major: string } | null;
  careers: PrintEntry[];
  projects: PrintEntry[];
  skills: Array<{ level: string; names: string[] }>;
  activities: Array<{ title: string; meta: string; detail: string }>;
  strengths: string[];
  motivation: string;
  /** 번역판에서 글이 없어 빠진 경력·프로젝트 수(한국어판은 0) */
  untranslated: number;
  empty: boolean;
};

export const PRINT_HEADINGS: Record<PrintLang, Record<"intro" | "education" | "career" | "project" | "skills" | "activities" | "strengths" | "motivation" | "birth" | "phone" | "email" | "address" | "portfolio", string>> = {
  ko: { intro: "자기소개", education: "학력", career: "경력", project: "프로젝트", skills: "기술 스택", activities: "활동·수상·자격", strengths: "강점", motivation: "지원 동기", birth: "생년월일", phone: "휴대폰", email: "이메일", address: "주소", portfolio: "링크" },
  ja: { intro: "自己PR", education: "学歴", career: "職歴", project: "プロジェクト", skills: "スキル", activities: "活動", strengths: "強み", motivation: "志望動機", birth: "生年月日", phone: "電話", email: "メール", address: "住所", portfolio: "リンク" },
  en: { intro: "Summary", education: "Education", career: "Experience", project: "Projects", skills: "Skills", activities: "Activities", strengths: "Strengths", motivation: "Motivation", birth: "Date of birth", phone: "Phone", email: "Email", address: "Address", portfolio: "Links" },
};

const LEVEL_ORDER: SkillLevel[] = ["confident", "used", "learning", ""];
const LEVEL_NAME: Record<PrintLang, Record<SkillLevel, string>> = {
  ko: { confident: "자신 있음", used: "프로젝트에 써 봄", learning: "배우는 중", "": "기타" },
  ja: { confident: "得意", used: "実務・制作で使用", learning: "学習中", "": "その他" },
  en: { confident: "Proficient", used: "Used in projects", learning: "Learning", "": "Other" },
};
const CATEGORY_NAME: Record<string, string> = {
  club: "동아리", external: "대외활동", award: "수상", certificate: "자격증", volunteer: "봉사", education: "교육", other: "기타",
};

const clean = (text: string) => text.replace(/\r\n?/g, "\n").trim();

function entryOf(entry: Entry): PrintEntry {
  return {
    id: entry.id,
    title: clean(entry.title),
    role: clean(entry.role),
    period: clean(entry.period),
    // 담당 업무·주요 성과는 줄마다 한 항목으로(글머리표 목록)
    lines: [entry.action, entry.result].flatMap(text => clean(text).split("\n")).map(line => line.replace(/^[-•·]\s*/, "").trim()).filter(Boolean),
    links: entry.links.map(link => validURL(link.url.trim())).filter(Boolean),
  };
}

function contactOf(profile: Profile, options: PrintOptions): PrintDocument["contact"] {
  const label = PRINT_HEADINGS[options.lang];
  const rows: PrintDocument["contact"] = [];
  if (options.contact && profile.phone.trim()) rows.push({ label: label.phone, value: profile.phone.trim() });
  if (options.contact && profile.email.trim()) rows.push({ label: label.email, value: profile.email.trim() });
  if (options.birthDate && profile.birthDate.trim()) rows.push({ label: label.birth, value: profile.birthDate.trim() });
  const address = options.address === "full" ? fullAddress(profile) : options.address === "residence" ? residence(profile) : "";
  if (address) rows.push({ label: label.address, value: address });
  const portfolio = validURL(profile.portfolio.trim());
  if (portfolio) rows.push({ label: label.portfolio, value: portfolio });
  return rows;
}

/**
 * 인쇄할 문서. record는 이미 고른 언어의 이력서다(일본어판·영문판은 translated.localize로 만든 것).
 * original은 연락처·영문 이름처럼 번역하지 않는 값을 읽는 한국어 원본이다.
 */
export function printDocument(record: ResumeRecord, original: ResumeRecord, items: readonly VaultItem[], options: PrintOptions): PrintDocument {
  const profile = record.profile;
  const entries = record.entries.filter(hasEntry).map(entryOf).filter(entry => entry.title || entry.role || entry.lines.length);
  const kinds = new Map(record.entries.map(entry => [entry.id, entry.kind]));
  const english = [original.profile.nameEnGiven, original.profile.nameEnFamily].map(part => part.trim()).filter(Boolean).join(" ");
  const subName = options.lang === "ja" ? clean(profile.kana) : options.lang === "ko" ? english : "";

  const skills = options.library
    ? LEVEL_ORDER.map(level => ({
        level: LEVEL_NAME[options.lang][level],
        names: items.filter(item => item.kind === "skill" && item.level === level).map(item => item.title.trim()).filter(Boolean),
      })).filter(group => group.names.length)
    : [];
  const korean = options.lang === "ko" && options.library;
  const activities = korean
    ? items
        .filter(item => item.kind === "activity")
        .map(item => ({
          title: item.title.trim(),
          meta: [item.category ? CATEGORY_NAME[item.category] : "", item.org.trim(), item.period.trim()].filter(Boolean).join(" · "),
          detail: clean(item.star?.result || item.detail || item.star?.action || ""),
        }))
    : [];
  const strengths = korean ? items.filter(item => item.kind === "trait").map(item => item.title.trim()).filter(Boolean) : [];
  const school = clean(profile.school);
  const major = clean(profile.major);

  const doc: PrintDocument = {
    lang: options.lang,
    name: clean(profile.name),
    subName,
    contact: contactOf(original.profile, options),
    intro: options.intro ? clean(profile.body) : "",
    education: school || major ? { school, major } : null,
    careers: entries.filter(entry => kinds.get(entry.id) === "career"),
    projects: entries.filter(entry => kinds.get(entry.id) === "project"),
    skills,
    activities,
    strengths,
    motivation: options.motivation ? clean(profile.motivation) : "",
    untranslated: options.lang === "ko" ? 0 : original.entries.filter(hasEntry).length - entries.length,
    empty: false,
  };
  doc.empty = !doc.name && !doc.intro && !doc.education && !doc.careers.length && !doc.projects.length && !doc.skills.length && !doc.activities.length;
  return doc;
}

/** 파일 이름 제안(인쇄 대화 상자의 기본 이름은 문서 제목을 따른다): "김지원_이력서". */
export function printTitle(doc: Pick<PrintDocument, "name" | "lang">): string {
  const word = doc.lang === "ja" ? "履歴書" : doc.lang === "en" ? "Resume" : "이력서";
  const name = doc.name.replace(/[\\/:*?"<>|]/g, "").trim();
  return name ? `${name}_${word}` : word;
}
