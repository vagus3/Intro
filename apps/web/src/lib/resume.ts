// Keys and labels are shared by the Korean editor, the Japanese version and the application form.
export const labels = {
  name: ["이름", "Name"], nameEnGiven: ["영문 이름(First name)", "First name"], nameEnFamily: ["영문 성(Last name)", "Last name"], kana: ["이름 읽기(フリガナ)", "Name reading (furigana)"],
  birthDate: ["생년월일", "Date of birth"], phone: ["휴대폰 번호", "Mobile number"], email: ["이메일", "Email"],
  postcode: ["우편번호", "Postal code"], region: ["시·도", "Province or metro city"], city: ["시·군·구", "City or district"],
  addressDetail: ["상세 주소", "Street address"], school: ["학교명", "School"], major: ["전공", "Major"],
  body: ["자기소개서 본문", "Personal statement"], motivation: ["지원 동기", "Motivation"],
  portfolio: ["포트폴리오 링크", "Portfolio URL"], project: ["프로젝트명", "Project name"], period: ["활동 기간", "Period"],
  company: ["회사·기관명", "Employer"], role: ["직무", "Role"], action: ["담당 업무", "Responsibilities"],
  result: ["주요 성과", "Achievements"],
} as const;
export type ProfileKey = keyof typeof labels;
export type Profile = Record<ProfileKey, string>;
export const profileKeys = Object.keys(labels) as ProfileKey[];
export const empty: Profile = {
  body:"", name:"", nameEnGiven:"", nameEnFamily:"", birthDate:"", phone:"", email:"", postcode:"", region:"", city:"", addressDetail:"",
  school:"", major:"", portfolio:"", project:"", period:"", company:"", role:"", action:"", result:"", motivation:"", kana:"",
};
export const sample: Profile = {
  ...empty,
  name:"김지원", school:"한빛대학교", company:"가온물류", role:"프론트엔드 인턴",
  action:"배차 대시보드에 가상 스크롤을 적용했습니다.", result:"첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.",
  motivation:"현장의 대기 시간을 줄이는 서비스 개발에 기여하고 싶습니다.",
  body:"사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다. 배차 대시보드의 성능을 개선했습니다.",
};
export const storageKey = "intro.resume.source.v1";

// Maximum lengths the editor, the API and the stored document all agree on.
export const profileLimits: Record<ProfileKey, number> = {
  body: 20000, motivation: 4000, action: 4000, result: 4000, portfolio: 2000,
  email: 254, school: 200, major: 200, project: 200, company: 200, role: 200, addressDetail: 200,
  name: 100, nameEnGiven: 60, nameEnFamily: 60, kana: 100, period: 100, region: 60, city: 60, phone: 40, postcode: 10, birthDate: 10,
};

// Korean administrative first-level divisions offered as suggestions for the 시·도 field.
export const koreanRegions = [
  "서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시",
  "경기도", "강원특별자치도", "충청북도", "충청남도", "전북특별자치도", "전라남도", "경상북도", "경상남도", "제주특별자치도",
];

export function parseProfile(raw: string | null): Profile {
  if (!raw) return empty;
  try {
    const stored = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return empty;
    const profile = {...empty};
    for (const key of profileKeys) if (typeof stored[key] === "string") profile[key] = stored[key];
    if (typeof stored.nameEn === "string" && !profile.nameEnGiven && !profile.nameEnFamily) {
      [profile.nameEnFamily, profile.nameEnGiven] = splitLegacyNameEn(stored.nameEn, profile.name);
    }
    return profile;
  } catch { return empty; }
}

// Join the non-empty parts with spaces, trimming each one.
function joinParts(...parts: string[]) {
  return parts.map(part => part.trim()).filter(Boolean).join(" ");
}
/** 거주지: 시·도와 시·군·구만 */
export function residence(profile: Pick<Profile, "region" | "city">) {
  return joinParts(profile.region, profile.city);
}
/** 주소: 시·도, 시·군·구, 상세 주소 (우편번호는 넣지 않음) */
export function fullAddress(profile: Pick<Profile, "region" | "city" | "addressDetail">) {
  return joinParts(profile.region, profile.city, profile.addressDetail);
}

// The checks below return true when a value is present and malformed. Empty values are never a problem.
export function phoneProblem(value: string) {
  const text = value.trim();
  if (!text) return false;
  const digits = text.replace(/\D/g, "").length;
  return !/^\+?[\d\s\-().]+$/.test(text) || digits < 9 || digits > 15;
}
export function emailProblem(value: string) {
  const text = value.trim();
  return Boolean(text) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
}
export function postcodeProblem(value: string) {
  const text = value.trim();
  return Boolean(text) && !/^(?:\d{5}|\d{3}-?\d{4})$/.test(text);
}
export function birthDateProblem(value: string) {
  const text = value.trim();
  if (!text) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return true;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1900 || month < 1 || month > 12) return true;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day < 1 || day > days;
}
/** 영문 이름 한 칸("Kim Jiwon" 또는 "Jiwon Kim")을 [성, 이름]으로 나눈다. 한글 이름의 성을 로마자로 쓴 단어를 성으로 보고,
 * 알 수 없으면 첫 단어를 성으로 본다(옛 입력 예시가 "Kim Jiwon"이었다). */
export function splitLegacyNameEn(value: string, koreanName = ""): [string, string] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [words[0] ?? "", ""];
  const surname = koreanSurnameSpellings(koreanName);
  const last = words[words.length - 1];
  if (surname.length && surname.includes(last.toLowerCase()) && !surname.includes(words[0].toLowerCase())) {
    return [last, words.slice(0, -1).join(" ")];
  }
  return [words[0], words.slice(1).join(" ")];
}
const surnameSpellings: Record<string, string[]> = {
  김: ["kim", "gim"], 이: ["lee", "yi", "rhee", "i"], 박: ["park", "pak", "bak"], 최: ["choi", "choe"], 정: ["jung", "jeong", "chung"],
  강: ["kang", "gang"], 조: ["cho", "jo"], 윤: ["yoon", "yun"], 장: ["jang", "chang"], 임: ["lim", "im", "rim"], 한: ["han"],
  오: ["oh", "o"], 서: ["seo", "suh"], 신: ["shin", "sin"], 권: ["kwon", "gwon"], 황: ["hwang"], 안: ["ahn", "an"], 송: ["song"],
  류: ["ryu", "yoo", "yu"], 유: ["yoo", "yu"], 홍: ["hong"], 전: ["jeon", "jun", "chun"], 고: ["ko", "go"], 문: ["moon", "mun"],
  손: ["son", "sohn"], 배: ["bae"], 백: ["baek", "paik"], 허: ["heo", "huh"], 남: ["nam"], 노: ["noh", "no", "roh"], 하: ["ha"],
};
function koreanSurnameSpellings(name: string) {
  const value = name.trim();
  return surnameSpellings[value.slice(0, 1)] ?? [];
}
/** 영문 이름 한 칸이 필요할 때. 영어 양식은 "Jiwon Kim", 한국어·일본어 양식은 성을 앞에 "Kim Jiwon". */
export function englishFullName(profile: Pick<Profile, "nameEnGiven" | "nameEnFamily">, familyFirst: boolean) {
  const parts = familyFirst ? [profile.nameEnFamily, profile.nameEnGiven] : [profile.nameEnGiven, profile.nameEnFamily];
  return parts.map(part => part.trim()).filter(Boolean).join(" ");
}
export function nameEnProblem(value: string) {
  const text = value.trim();
  // Only Latin letters, digits and punctuation up to U+024F are accepted.
  return Boolean(text) && /[^ -ɏ]/.test(text);
}

// Plain text can be reused as a whole or by section when the writer supplies headings.
const headings = {
  motivation: /^(지원\s*동기|motivation|志望動機|志望理由)$/i, action: /^(담당\s*업무|내가 한 일|responsibilities|担当業務|業務内容)$/i,
  result: /^(주요\s*성과|성과|achievements?|実績|成果|主な実績)$/i, experience: /^(프로젝트(?:\s*경험)?|경험|경력|experience|職務経歴|経験|プロジェクト経験)$/i,
  body: /^(자기\s*소개(?:서)?|소개|about me|personal statement|自己PR|自己ＰＲ|自己紹介)$/i,
};
export function resumeSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of body.split(/\r?\n/)) {
    const parts = line.trim().replace(/^#{1,6}\s*/, "").match(/^(?:\[([^\]]+)\]\s*[:：]?\s*(.*)|([^:：]+?)\s*[:：]\s*(.*)|(.+))$/);
    const heading = parts && Object.entries(headings).find(([, pattern]) => pattern.test((parts[1] ?? parts[3] ?? parts[5]).trim()));
    if (heading && parts) {
      current = heading[0];
      const rest = (parts[2] ?? parts[4] ?? "").trim();
      sections[current] = ((sections[current] || "") + "\n" + rest).trim();
    } else if (current) sections[current] += "\n" + line;
  }
  for (const key of Object.keys(sections)) sections[key] = sections[key].trim();
  return sections;
}
