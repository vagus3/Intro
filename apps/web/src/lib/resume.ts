export const labels = {
  body: ["자기소개서 본문", "Personal statement"], name: ["이름", "Name"], school: ["학교명", "School"],
  email: ["이메일", "Email"], phone: ["연락처", "Phone"], major: ["전공", "Major"],
  portfolio: ["포트폴리오 링크", "Portfolio URL"], project: ["프로젝트명", "Project name"], period: ["활동 기간", "Period"],
  company: ["회사·기관명", "Employer"], role: ["직무", "Role"], action: ["담당 업무", "Responsibilities"],
  result: ["주요 성과", "Achievements"], motivation: ["지원 동기", "Motivation"],
  kana: ["이름 읽기(フリガナ)", "Name reading (furigana)"],
} as const;
export type ProfileKey = keyof typeof labels;
export type Profile = Record<ProfileKey, string>;
export const profileKeys = Object.keys(labels) as ProfileKey[];
export const empty: Profile = {body:"", name:"", school:"", email:"", phone:"", major:"", portfolio:"", project:"", period:"", company:"", role:"", action:"", result:"", motivation:"", kana:""};
export const sample: Profile = {
  ...empty,
  name:"김지원", school:"한빛대학교", company:"가온물류", role:"프론트엔드 인턴",
  action:"배차 대시보드에 가상 스크롤을 적용했습니다.", result:"첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.",
  motivation:"현장의 대기 시간을 줄이는 서비스 개발에 기여하고 싶습니다.",
  body:"사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다. 배차 대시보드의 성능을 개선했습니다.",
};
export const storageKey = "intro.resume.source.v1";

export function parseProfile(raw: string | null): Profile {
  if (!raw) return empty;
  try {
    const stored = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return empty;
    const profile = {...empty};
    for (const key of profileKeys) if (typeof stored[key] === "string") profile[key] = stored[key];
    return profile;
  } catch { return empty; }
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
