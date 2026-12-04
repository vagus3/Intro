import { resumeSections, type Profile } from "./resume";
import { applicationProfile, hasEntry, type ResumeRecord } from "./experiences";

export type ConnectedTarget = {connection:string; host:string; title:string; path:string; siteId?:string; launchId?:string};
export type Source = keyof Profile | "experience" | "choose";
export type Field = { key: string; kind: Source; label: string; value: string; max: number };
type Change = { key: string; before: string; after: string };
export type Request = { op: "status" | "read" | "apply" | "open"; changes?: Change[]; connection?: string };
type LaunchRequest = {op:"launch"; siteId:string; launchId:string};
export type Reply = { targets?: ConnectedTarget[]; host: string; fields: Field[]; connection?: string; applied?: string[]; skipped?: string[]; error?: string };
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
    if (subject && role && (action || result)) {
      const korean = /[가-힣]/.test(action + result + role);
      if (korean) opening = subject + (profile.project ? " 프로젝트에서 " : "에서 ") + role + " 역할을 맡았습니다.";
      else opening = "My role " + (profile.project ? "on " : "at ") + subject + " was " + role + ".";
    }
    return [opening, ...contributions, field.kind === "body" ? profile.motivation.trim() : ""]
      .filter(Boolean).join(" ") || sections.experience || (field.kind === "experience" ? profile.body.trim() : "");
  }
  return profile[field.kind].trim() || sections[field.kind] || "";
}

// Match a prompt to evidence the applicant actually wrote.
const topics = [
  /협업|협력|팀워크|팀원|협의|협동|teamwork|collaborat/i,
  /갈등|의견 차이|의견 충돌|conflict|disagreement/i,
  /실패|좌절|실수|failure|setback/i,
  /개선|성능|최적화|improv|optimi/i,
  /리더십|이끌|팀장|leadership|led a team/i,
];
function answerFor(field: Field, record: ResumeRecord, preferred?: Profile, style = "업무 먼저") {
  const entries = record.entries.filter(hasEntry);
  const themes = topics.filter(topic => topic.test(field.label));
  const project = field.kind === "project" || /프로젝트|project/i.test(field.label);
  const career = field.kind === "company" || /근무|직장|직무 경험|work experience/i.test(field.label);
  let relevant = entries;
  if (project || career) {
    relevant = entries.filter(entry => entry.kind === (project ? "project" : "career"));
    if (entries.length && !relevant.length && !preferred) return "";
  }
  if (field.kind === "choose" || field.kind === "experience") {
    if (themes.length) relevant = relevant.filter(entry => themes.every(topic =>
      topic.test([entry.title, entry.action, entry.result].join(" "))));
    if (field.kind === "choose" && !themes.length &&
        !/직무.*(?:강점|역량)|(?:강점|역량).*직무|strengths?.*(?:job|role)/i.test(field.label)) return "";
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
    if (field.max >= 0 && answer.length > field.max) {
      if (!["body", "experience", "choose", "result", "action", "motivation"].includes(field.kind)) continue;
      // Use complete source sentences within the site's limit; never cut a sentence or an identifier.
      const sentences = answer.split(/(?<=[.!?。！？])\s+|\n+/u);
      let fitted = "";
      for (const sentence of sentences) {
        const next = [fitted, sentence.trim()].filter(Boolean).join(" ");
        if (next.length <= field.max) fitted = next;
      }
      answer = fitted;
    }
    if (!answer) continue;
    changes.push({key:field.key, before:"", after:answer});
  }
  const result = changes.length ? await run({op:"apply", connection:form.connection, changes}) : null;
  const filled = result?.applied?.length || 0;
  return {filled, existing, review:form.fields.length - existing - filled, total:form.fields.length};
}
