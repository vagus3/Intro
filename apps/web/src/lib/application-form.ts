import { birthDateProblem, englishFullName, fullAddress, residence, resumeSections, type Profile } from "./resume.ts";
import { applicationProfile, hasEntry, type ResumeRecord } from "./experiences.ts";
import { isJapanese, splitName, toHiragana } from "./japanese.ts";

export type ConnectedTarget = {connection:string; host:string; title:string; path:string; siteId?:string; launchId?:string};
// Japanese forms split the name and its reading (furigana) into family and given parts.
export type NameKind = "familyName" | "givenName" | "familyKana" | "givenKana";
// "address" is the full street address, "residence" only province and district.
export type AddressKind = "address" | "residence";
export type DateFormat = "iso" | "compact" | "dot" | "slash";
export type Source = keyof Profile | NameKind | AddressKind | "nameEn" | "experience" | "choose";
/** max: 글자 수 상한(-1이면 없음). maxWords: 영어 양식의 단어 수 상한(없으면 undefined). */
export type Field = { key: string; kind: Source; label: string; value: string; max: number; maxWords?: number; format?: DateFormat };

/** Format an ISO birth date for a form. Returns "" when the value is empty or not an ISO date. */
export function formatBirthDate(iso: string, format: DateFormat = "dot") {
  const text = iso.trim();
  if (!text || birthDateProblem(text) || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const [year, month, day] = text.split("-");
  if (format === "iso") return text;
  if (format === "compact") return year + month + day;
  if (format === "slash") return year + "/" + month + "/" + day;
  return year + "." + month + "." + day;
}
type Change = { key: string; before: string; after: string };
export type Request = { op: "status" | "read" | "apply" | "open"; changes?: Change[]; connection?: string };
type LaunchRequest = {op:"launch"; siteId:string; launchId:string};
/** 연결 확장이 채용 사이트 탭에서 본 로그인 상태(job-site-accounts.ts의 AccountCheck와 같은 모양). */
export type SessionCheck = { siteId: string; session: "" | "in" | "out"; checked: string };
export type Reply = { targets?: ConnectedTarget[]; accounts?: SessionCheck[]; host: string; lang?: string; fields: Field[]; connection?: string; applied?: string[]; skipped?: string[]; error?: string };
export type Proposal = Field & { after: string; selected: boolean };

export function connect(request: Request | LaunchRequest, timeoutMessage: string, timeoutMs = 6000): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const cleanup = () => {
      window.removeEventListener("intro-form-response", receive);
      window.clearTimeout(timer);
    };
    function receive(event: Event) {
      const reply = (event as CustomEvent<Reply & { id: string }>).detail;
      if (reply?.id !== id) return;
      cleanup();
      if (reply.error) reject(new Error(reply.error));
      else resolve(reply);
    }
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    window.addEventListener("intro-form-response", receive);
    window.dispatchEvent(new CustomEvent("intro-form-request", {detail:{id, request}}));
  });
}

export function draft(field: Field, profile: Profile, style: string) {
  if (field.kind === "choose") return "";
  if (field.kind === "address") return fullAddress(profile);
  if (field.kind === "residence") return residence(profile);
  if (field.kind === "birthDate") return formatBirthDate(profile.birthDate, field.format);
  if (field.kind === "nameEn") return englishFullName(profile, true);
  if (field.kind === "familyName" || field.kind === "givenName") {
    // 영문 지원서(이름이 라틴 문자)는 인적 사항의 영문 성·이름을 그대로 쓴다.
    if (!/[가-힣぀-ヿ一-鿿]/.test(profile.name) && (profile.nameEnFamily.trim() || profile.nameEnGiven.trim())) {
      return (field.kind === "familyName" ? profile.nameEnFamily : profile.nameEnGiven).trim();
    }
    const [family, given] = splitName(profile.name);
    return field.kind === "familyName" ? family : given;
  }
  if (field.kind === "kana" || field.kind === "familyKana" || field.kind === "givenKana") {
    const [family, given] = splitName(profile.kana);
    const reading = field.kind === "kana" ? profile.kana.trim() : field.kind === "familyKana" ? family : given;
    return /ふりがな|せい|めい/.test(field.label) ? toHiragana(reading) : reading;
  }
  const sections = resumeSections(profile.body);
  const action = profile.action.trim() || sections.action || "";
  const result = profile.result.trim() || sections.result || "";
  if (style === "기존 답변에 성과 보강" && field.value.trim() && ["experience", "result"].includes(field.kind)) {
    const previous = field.value.trim();
    return result && !previous.includes(result) ? previous + " " + result : previous;
  }
  if (field.kind === "body" && profile.body.trim()) return profile.body.trim();
  if (field.kind === "body" || field.kind === "experience") {
    const contributions = style === "성과 먼저" ? [result, action] : [action, result];
    if (field.kind === "experience" && style === "성과만 간결하게") return result || action || sections.experience || "";
    const subject = profile.project.trim() || profile.company.trim();
    const role = profile.role.trim();
    let opening = "";
    const japanese = isJapanese(action + result + role + subject);
    if (subject && role && (action || result)) {
      const korean = /[가-힣]/.test(action + result + role);
      if (japanese) opening = subject + (profile.project ? "で" + role + "を担当しました。" : "で" + role + "として勤務しました。");
      else if (korean) opening = subject + (profile.project ? " 프로젝트에서 " : "에서 ") + role + " 역할을 맡았습니다.";
      else opening = "My role " + (profile.project ? "on " : "at ") + subject + " was " + role + ".";
    }
    // Japanese sentences are written without spaces between them.
    return [opening, ...contributions, field.kind === "body" ? profile.motivation.trim() : ""]
      .filter(Boolean).join(japanese ? "" : " ") || sections.experience || (field.kind === "experience" ? profile.body.trim() : "");
  }
  return profile[field.kind].trim() || sections[field.kind] || "";
}

// Match a prompt to evidence the applicant actually wrote.
const topics = [
  /협업|협력|팀워크|팀원|협의|협동|teamwork|collaborat|協働|協力|チームワーク|チームで/i,
  /갈등|의견 차이|의견 충돌|conflict|disagreement|対立|意見の(?:相違|違い|食い違い)|衝突/i,
  /실패|좌절|실수|failure|setback|失敗|挫折/i,
  /개선|성능|최적화|improv|optimi|改善|最適化|効率化|性能/i,
  /리더십|이끌|팀장|leadership|led a team|リーダーシップ|リーダー|率いた/i,
];
function answerFor(field: Field, record: ResumeRecord, preferred?: Profile, style = "업무 먼저") {
  const entries = record.entries.filter(hasEntry);
  const themes = topics.filter(topic => topic.test(field.label));
  const project = field.kind === "project" || /프로젝트|project|プロジェクト/i.test(field.label);
  const career = field.kind === "company" || /근무|직장|직무 경험|work experience|職務経歴|職歴|勤務|職務経験|業務経験/i.test(field.label);
  let relevant = entries;
  if (project || career) {
    relevant = entries.filter(entry => entry.kind === (project ? "project" : "career"));
    if (entries.length && !relevant.length && !preferred) return "";
  }
  if (field.kind === "choose" || field.kind === "experience") {
    if (themes.length) relevant = relevant.filter(entry => themes.every(topic =>
      topic.test([entry.title, entry.action, entry.result].join(" "))));
    if (field.kind === "choose" && !themes.length &&
        !/직무.*(?:강점|역량)|(?:강점|역량).*직무|strengths?.*(?:job|role)|強み|長所|活かせる/i.test(field.label)) return "";
    if (themes.length && !relevant.length) {
      // A résumé pasted as one document can still contain an answer to this question.
      return (preferred || record.profile).body.split(/\n\s*\n/).map(p => p.trim()).find(p => themes.every(topic => topic.test(p))) || "";
    }
  }
  const entry = relevant.find(item => item.action.trim() || item.result.trim()) || relevant[0];
  const profile = preferred || applicationProfile(record, entry);
  const source = field.kind === "choose" ? "experience" : field.kind;
  if ((source === "experience" || source === "action" || source === "result") && themes.length &&
      !themes.every(topic => topic.test([profile.project, profile.company, profile.action, profile.result].join(" ")))) return "";
  return draft({...field, kind:source}, profile, style);
}

/**
 * Keep the leading sentences that fit within the site's limit. Never cut a sentence or an identifier,
 * and stop at the first sentence that does not fit so the answer still reads in order.
 */
export function fitSentences(text: string, max: number, maxWords?: number) {
  const japanese = isJapanese(text);
  const sentences = text.split(/(?<=[。！？])|(?<=[.!?])\s+|\n+/u).map(sentence => sentence.trim()).filter(Boolean);
  let fitted = "";
  for (const sentence of sentences) {
    const next = fitted ? fitted + (japanese ? "" : " ") + sentence : sentence;
    if ((max >= 0 && next.length > max) || (maxWords !== undefined && countWords(next) > maxWords)) break;
    fitted = next;
  }
  return fitted;
}

/** 영어 양식의 단어 수. 공백으로 나눈 덩어리 수(하이픈으로 이은 말은 한 단어). */
export function countWords(text: string) {
  const value = text.trim();
  return value ? value.split(/\s+/u).length : 0;
}

/** 양식 칸의 상한(글자 수·단어 수)을 넘는지. */
export function overLimit(field: Pick<Field, "max" | "maxWords">, text: string) {
  return (field.max >= 0 && text.length > field.max) || (field.maxWords !== undefined && countWords(text) > field.maxWords);
}

export async function fillEmptyFields(
  run: (request: Request) => Promise<Reply>, record: ResumeRecord, connection?: string, preferred?: Profile, style?: string
) {
  const form = await run({op:"read", connection});
  if (connection && form.connection !== connection) throw new Error("연결한 지원서가 바뀌었어요. 다시 선택하세요.");
  const counts = new Map<string, number>();
  for (const field of form.fields) {
    const signature = field.kind + "/" + field.label;
    counts.set(signature, (counts.get(signature) || 0) + 1);
  }
  const changes: Change[] = [];
  let existing = 0;
  for (const field of form.fields) {
    if (field.value !== "") { existing++; continue; }
    if (counts.get(field.kind + "/" + field.label) !== 1) continue;
    let answer = answerFor(field, record, preferred, style).trim();
    if (overLimit(field, answer)) {
      if (!["body", "experience", "choose", "result", "action", "motivation"].includes(field.kind)) continue;
      answer = fitSentences(answer, field.max, field.maxWords);
    }
    if (!answer) continue;
    changes.push({key:field.key, before:"", after:answer});
  }
  const result = changes.length ? await run({op:"apply", connection:form.connection, changes}) : null;
  const filled = result?.applied?.length || 0;
  return {filled, existing, review:form.fields.length - existing - filled, total:form.fields.length};
}
