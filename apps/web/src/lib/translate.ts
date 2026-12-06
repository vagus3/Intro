/**
 * 이력서 번역 API 클라이언트(브라우저용). POST /api/v1/ai/translate
 * 서버가 이름·연락처를 가린 채 AI에 보내고, 결과는 호출한 쪽이 저장한다(로그인 시 계정, 아니면 이 브라우저).
 * 영문 이름·생년월일·주소 같은 새 인적 사항 칸은 번역 항목에 넣지 않는다(translationFields에 없음).
 */
import { api, ApiError } from "./api";
import { japaneseValue, setJapanese, suggestKana, type JapaneseVersion, type TranslationField } from "./japanese";
import type { ResumeRecord } from "./experiences";

export type TranslationFailure = "login" | "busy" | "unavailable" | "failed";
export class TranslationError extends Error {
  constructor(public reason: TranslationFailure, detail = "") { super(detail || reason); }
}

type Item = {key: string; text: string; kind: "prose" | "short"};
type Reply = {items: {key: string; text: string}[]; missing: string[]};
const requestChars = 12000;

async function send(items: Item[], name: string, nameJa: string): Promise<Reply> {
  try {
    return await api<Reply>("/ai/translate", {method:"POST", body:JSON.stringify({
      target:"ja", items, ...(name ? {name} : {}), ...(nameJa ? {name_ja:nameJa} : {}),
    })});
  } catch (error) {
    if (!(error instanceof ApiError)) throw new TranslationError("unavailable");
    // 로그인하지 않았으면 CSRF 검사(403)나 인증 검사(401)에서 막힌다.
    if (error.status === 401 || error.status === 403) throw new TranslationError("login");
    if (error.status === 429) throw new TranslationError("busy");
    if (error.status === 502) throw new TranslationError("failed", error.detail);
    if (error.status >= 500) throw new TranslationError("unavailable");
    throw new TranslationError("failed", error.detail);
  }
}

export type JapaneseChange = {path: string; value: string; source: string};

/**
 * 원문이 있는데 일본어가 없거나 원문이 바뀐 칸을 번역한다. 결과는 바꿀 칸 목록(changes)으로 돌려주고,
 * 저장은 호출한 쪽이 최신 일본어판에 덧씌운다(변환하는 동안 사용자가 고친 다른 칸을 지우지 않도록).
 * 이름 두 칸(氏名·フリガナ)은 서버로 보내지 않고 이 기기에서 가타카나 읽기를 제안한다.
 * 여러 번에 나눠 보내다 중간에 실패하면, 그때까지 받은 번역은 살리고 error에 이유를 담아 돌려준다.
 */
export async function convertToJapanese(record: ResumeRecord, version: JapaneseVersion, pending: TranslationField[]) {
  const changes: JapaneseChange[] = [];
  const names = pending.filter(field => field.path === "profile.name" || field.path === "profile.kana");
  const reading = suggestKana(record.profile.name);
  if (reading) for (const field of names) changes.push({path:field.path, value:reading, source:field.text});
  const items: Item[] = pending.filter(field => !names.includes(field) && field.text.trim())
    .map(field => ({key:field.path, text:field.text, kind:field.kind}));
  const nameJa = (changes.find(change => change.path === "profile.name")?.value ?? japaneseValue(version, "profile.name")).trim();
  let translated = 0;
  let error: TranslationError | null = null;
  const missing: string[] = [];
  for (let start = 0; start < items.length;) {
    const chunk: Item[] = [];
    let size = 0;
    while (start < items.length && (!chunk.length || size + items[start].text.length <= requestChars)) {
      size += items[start].text.length;
      chunk.push(items[start++]);
    }
    try {
      const reply = await send(chunk, record.profile.name.trim(), nameJa);
      for (const item of reply.items) {
        const field = pending.find(candidate => candidate.path === item.key);
        if (!field) continue;
        changes.push({path:field.path, value:item.text, source:field.text});
        translated++;
      }
      missing.push(...reply.missing);
    } catch (failure) {
      error = failure instanceof TranslationError ? failure : new TranslationError("unavailable");
      missing.push(...chunk.map(item => item.key), ...items.slice(start).map(item => item.key));
      break;
    }
  }
  return {changes, translated, missing, named:Boolean(reading && names.length), error};
}

export function applyChanges(version: JapaneseVersion, changes: JapaneseChange[]) {
  return changes.reduce((next, change) => setJapanese(next, change.path, change.value, change.source), version);
}
