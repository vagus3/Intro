/**
 * 일본어 지원서용 이력서(한국어 원본의 일본어판).
 *
 * - 구조(경험 추가·삭제, 링크, 첨부)는 한국어 원본을 따르고, 글만 일본어로 따로 둔다.
 * - 항목마다 번역·편집할 때의 원문 지문(fingerprint)을 기록해, 원본이 바뀐 항목을 찾아낸다.
 * - 이름 읽기(フリガナ)는 서버로 보내지 않고 이 기기에서 가타카나로 제안한다(사용자가 고칠 수 있음).
 * - 영문 이름·생년월일·휴대폰 번호·이메일·우편번호·주소 같은 인적 사항은 번역하지 않고 한국어 원본 값을 그대로 쓴다(localize).
 * 브라우저 저장소에만 둔다(키: intro.resume.ja.v1). 탈퇴할 때 지우는 intro.* 범위에 포함된다.
 */
import { empty, type Profile } from "./resume.ts";
import { hasEntry, type Entry, type EntryText, type ResumeRecord } from "./experiences.ts";

export const japaneseStorageKey = "intro.resume.ja.v1";

export type JapaneseProfileKey = "body" | "motivation" | "school" | "major" | "name" | "kana";
export type JapaneseVersion = {
  profile: Partial<Record<JapaneseProfileKey, string>>;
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

export const emptyJapanese: JapaneseVersion = {profile:{}, entries:{}, sources:{}};
/** 이력서가 비어 있을 때 일본어 예시 양식을 체험하는 가상의 프로필. */
export const japaneseSample: Profile = {
  ...empty,
  name:"キム ジウォン", kana:"キム ジウォン", school:"ハンビッ大学", major:"コンピュータ工学科",
  company:"ガオン物流", role:"フロントエンドインターン",
  action:"配車ダッシュボードに仮想スクロールを導入しました。", result:"初期表示時間を4.2秒から1.6秒に短縮しました。",
  motivation:"現場の待ち時間を減らすサービスの開発に貢献したいと考えています。",
  body:"ユーザーの待ち時間を減らすフロントエンドエンジニアです。配車ダッシュボードの表示性能を改善しました。",
};
const profileKeys: JapaneseProfileKey[] = ["body", "motivation", "school", "major", "name", "kana"];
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

export function parseJapanese(raw: string | null): JapaneseVersion {
  if (!raw) return emptyJapanese;
  try {
    const stored = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return emptyJapanese;
    const version: JapaneseVersion = {profile:{}, entries:{}, sources:{}};
    for (const key of profileKeys) if (typeof stored.profile?.[key] === "string") version.profile[key] = stored.profile[key];
    for (const [id, item] of Object.entries(stored.entries ?? {})) {
      if (!item || typeof item !== "object") continue;
      const entry: Partial<Record<EntryText, string>> = {};
      for (const key of entryKeys) if (typeof (item as Record<string, unknown>)[key] === "string") entry[key] = (item as Record<string, string>)[key];
      version.entries[id] = entry;
    }
    for (const [path, value] of Object.entries(stored.sources ?? {})) if (typeof value === "string") version.sources[path] = value;
    return version;
  } catch { return emptyJapanese; }
}

export function serializeJapanese(version: JapaneseVersion): string | null {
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

/** 일본어판에 대응하는 원문 항목. 이름 두 칸의 원문은 한국어 이름이다. */
export function translationFields(record: ResumeRecord, version: JapaneseVersion = emptyJapanese): TranslationField[] {
  const {profile} = record;
  const fields: TranslationField[] = [
    {path:"profile.body", text:profile.body, kind:"prose", section:"introduction", label:sectionLabels.body},
    {path:"profile.motivation", text:profile.motivation, kind:"prose", section:"introduction", label:sectionLabels.motivation},
    {path:"profile.name", text:profile.name, kind:"short", section:"contact", label:sectionLabels.name},
    {path:"profile.kana", text:profile.name, kind:"short", section:"contact", label:sectionLabels.kana},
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

export function japaneseValue(version: JapaneseVersion, path: string) {
  const [scope, id, key] = path.split(".");
  if (scope === "profile") return version.profile[id as JapaneseProfileKey] ?? "";
  return version.entries[id]?.[key as EntryText] ?? "";
}

/** 일본어 칸 하나를 바꾸고, 그때의 원문 지문을 함께 기록한다(직접 고친 칸도 '최신'으로 본다). */
export function setJapanese(version: JapaneseVersion, path: string, value: string, sourceText: string): JapaneseVersion {
  const [scope, id, key] = path.split(".");
  const sources = {...version.sources, [path]:fingerprint(sourceText)};
  if (scope === "profile") return {...version, profile:{...version.profile, [id]:value}, sources};
  return {...version, entries:{...version.entries, [id]:{...version.entries[id], [key]:value}}, sources};
}

export function fieldState(field: TranslationField, version: JapaneseVersion): FieldState {
  const japanese = japaneseValue(version, field.path).trim();
  if (!field.text.trim()) return japanese ? "current" : "empty";
  if (!japanese) return "missing";
  return version.sources[field.path] === fingerprint(field.text) ? "current" : "stale";
}

export function summarize(record: ResumeRecord, version: JapaneseVersion) {
  const fields = translationFields(record, version);
  const states = fields.map(field => fieldState(field, version));
  const count = (state: FieldState) => states.filter(item => item === state).length;
  return {
    fields, states,
    current:count("current"), stale:count("stale"), missing:count("missing"),
    pending:fields.filter((_, index) => states[index] === "stale" || states[index] === "missing"),
  };
}

/** 일본어 지원서에 넣을 이력서. 연락처·링크는 원본을 그대로 쓰고, 일본어가 없는 글 칸은 비워 둔다. */
export function localize(record: ResumeRecord, version: JapaneseVersion): ResumeRecord {
  const entries = record.entries.map(entry => {
    const japanese = version.entries[entry.id] ?? {};
    return {...entry, title:japanese.title ?? "", role:japanese.role ?? "", period:japanese.period ?? "",
      action:japanese.action ?? "", result:japanese.result ?? ""};
  });
  const career = entries.find(entry => entry.kind === "career");
  const ja = version.profile;
  const profile: Profile = {
    ...record.profile,
    body:ja.body ?? "", motivation:ja.motivation ?? "", school:ja.school ?? "", major:ja.major ?? "",
    name:ja.name ?? "", kana:ja.kana ?? "",
    company:career?.title ?? "", role:career?.role ?? "", action:career?.action ?? "", result:career?.result ?? "",
    period:career?.period ?? "", project:"",
  };
  return {profile, entries};
}

// ---------------------------------------------------------------------------
// 한국어 이름 → 가타카나 읽기 제안
// ---------------------------------------------------------------------------
const twoSyllableSurnames = ["남궁", "황보", "제갈", "사공", "선우", "서문", "독고", "동방"];

/** 성과 이름을 나눈다. 띄어 쓴 이름은 그대로, 붙여 쓴 한글 이름은 성(1~2음절)을 떼어 낸다. */
export function splitName(name: string): [string, string] {
  const value = name.trim();
  const parts = value.split(/[\s　・·]+/).filter(Boolean);
  if (parts.length > 1) return [parts[0], parts.slice(1).join(" ")];
  if (!/^[가-힣]{2,}$/.test(value)) return [value, ""];
  const surname = twoSyllableSurnames.find(prefix => value.startsWith(prefix) && value.length > 2) ?? value[0];
  return [surname, value.slice(surname.length)];
}

type Row = readonly [string, string, string, string, string];
const rows: Record<string, Row> = {
  "": ["ア", "イ", "ウ", "エ", "オ"], k: ["カ", "キ", "ク", "ケ", "コ"], g: ["ガ", "ギ", "グ", "ゲ", "ゴ"],
  n: ["ナ", "ニ", "ヌ", "ネ", "ノ"], t: ["タ", "ティ", "トゥ", "テ", "ト"], d: ["ダ", "ディ", "ドゥ", "デ", "ド"],
  r: ["ラ", "リ", "ル", "レ", "ロ"], m: ["マ", "ミ", "ム", "メ", "モ"], p: ["パ", "ピ", "プ", "ペ", "ポ"],
  b: ["バ", "ビ", "ブ", "ベ", "ボ"], s: ["サ", "シ", "ス", "セ", "ソ"], ch: ["チャ", "チ", "チュ", "チェ", "チョ"],
  j: ["ジャ", "ジ", "ジュ", "ジェ", "ジョ"], h: ["ハ", "ヒ", "フ", "ヘ", "ホ"],
};
// 초성 19자: [무성 행, 유성 행(모음·울림소리 받침 뒤), 된소리 여부]
const initials: readonly [string, string, boolean][] = [
  ["k", "g", false], ["k", "k", true], ["n", "n", false], ["t", "d", false], ["t", "t", true], ["r", "r", false],
  ["m", "m", false], ["p", "b", false], ["p", "p", true], ["s", "s", false], ["s", "s", true], ["", "", false],
  ["ch", "j", false], ["ch", "ch", true], ["ch", "ch", false], ["k", "k", false], ["t", "t", false], ["p", "p", false], ["h", "h", false],
];
// 중성 21자: [반모음(y·w·없음), 모음 위치(a i u e o)]
const medials: readonly ["" | "y" | "w", number][] = [
  ["", 0], ["", 3], ["y", 0], ["y", 3], ["", 4], ["", 3], ["y", 4], ["y", 3], ["", 4], ["w", 0], ["w", 3],
  ["w", 3], ["y", 4], ["", 2], ["w", 4], ["w", 3], ["w", 1], ["y", 2], ["", 2], ["", 1], ["", 1],
];
// 종성 28자의 받침 소리와, 다음 음절 초성 ㅇ으로 넘어갈 때(연음)의 초성 번호
const finals: readonly [string, number][] = [
  ["", -1], ["ク", 0], ["ク", 1], ["ク", -1], ["ン", 2], ["ン", -1], ["ン", -1], ["ッ", 3], ["ル", 5], ["ク", -1], ["ム", -1],
  ["ル", -1], ["ル", -1], ["ル", -1], ["プ", -1], ["ル", -1], ["ム", 6], ["プ", 7], ["プ", -1], ["ッ", 9], ["ッ", 10],
  ["ン", -1], ["ッ", 12], ["ッ", 14], ["ク", 15], ["ッ", 16], ["プ", 17], ["", -1],
];
const smallVowels = ["ァ", "ィ", "ゥ", "ェ", "ォ"];
const sonorantFinals = new Set(["ン", "ル", "ム"]);

function kana(row: string, glide: "" | "y" | "w", vowel: number) {
  const line = rows[row];
  if (glide === "y") {
    if (row === "") return ["ヤ", "イ", "ユ", "イェ", "ヨ"][vowel];
    if (row === "ch" || row === "j") return line[vowel];
    if (vowel === 3) return line[3];
    const base = row === "s" ? "シ" : line[1];
    return base + (["ャ", "", "ュ", "", "ョ"][vowel] || "");
  }
  if (glide === "w") {
    if (row === "") return ["ワ", "ウィ", "ウ", "ウェ", "ウォ"][vowel];
    if (row === "ch" || row === "j") return line[vowel];
    return line[2] + smallVowels[vowel];
  }
  return line[vowel];
}

/** 한 단어(성 또는 이름)를 가타카나로. previous는 앞 단어 끝소리(유성음화 판단용). */
function transliterateWord(word: string, previous: string): {text:string; end:string} | null {
  const syllables = Array.from(word).map(char => {
    const code = char.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return null;
    return {initial:Math.floor(code / 588), medial:Math.floor((code % 588) / 28), final:code % 28};
  });
  if (!syllables.length || syllables.some(syllable => !syllable)) return null;
  const list = syllables as {initial:number; medial:number; final:number}[];
  // 연음: 받침 뒤에 초성 ㅇ이 오면 받침이 다음 음절의 초성이 된다(연아 → 여나 → ヨナ).
  for (let index = 0; index + 1 < list.length; index++) {
    const moved = finals[list[index].final][1];
    if (list[index + 1].initial === 11 && list[index].final === 27) list[index].final = 0;
    else if (list[index + 1].initial === 11 && moved >= 0) { list[index + 1].initial = moved; list[index].final = 0; }
  }
  let out = "";
  let before = previous;
  list.forEach((syllable, index) => {
    const [plain, voiced, tense] = initials[syllable.initial];
    const voicedContext = before === "vowel" || sonorantFinals.has(before);
    const row = voicedContext ? voiced : plain;
    if (tense && index > 0 && before === "vowel") out += "ッ";
    const [glide, vowel] = medials[syllable.medial];
    // ㅢ는 자음 뒤에서 ㅣ로(희 → ヒ), 단독으로는 ウィ
    out += syllable.medial === 19 && syllable.initial !== 11 ? rows[row][1] : syllable.medial === 19 ? "ウィ" : kana(row, glide, vowel);
    const ending = finals[syllable.final][0];
    out += ending;
    before = ending || "vowel";
  });
  return {text:out, end:before};
}

/** "김지원" → "キム ジウォン". 한글이 아닌 이름은 제안하지 않는다(""). */
export function suggestKana(name: string) {
  const [family, given] = splitName(name);
  if (!family || !/^[가-힣]+$/.test(family + given)) return "";
  const first = transliterateWord(family, "start");
  if (!first) return "";
  if (!given) return first.text;
  const second = transliterateWord(given, first.end);
  return second ? first.text + " " + second.text : "";
}

export function toHiragana(text: string) {
  return text.replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

export function isJapanese(text: string) {
  return /[぀-ヿ]/.test(text);
}
