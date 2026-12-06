"use client";

import { useState, type ReactNode } from "react";
import { BriefcaseBusiness, FileText, FolderOpen, GraduationCap, Languages, UserRound, type LucideIcon } from "lucide-react";
import type { ResumeRecord } from "@/lib/experiences";
import { fieldState, japaneseValue, setJapanese, suggestKana, summarize, type TranslationField } from "@/lib/japanese";
import { aiPending, ConversionConsent, ConversionMessage, useJapaneseConversion } from "./japanese-conversion";
import { changeJapanese, useJapaneseVersion } from "./use-japanese";
import { useCopy } from "./display-preferences";
import { AiMark } from "./ui";

const sections: {id: TranslationField["section"]; ko: string; en: string; ja: string; icon: LucideIcon}[] = [
  {id:"introduction", ko:"자기소개", en:"Personal statement", ja:"自己PR・志望動機", icon:FileText},
  {id:"contact", ko:"이름", en:"Name", ja:"氏名・フリガナ", icon:UserRound},
  {id:"education", ko:"학력", en:"Education", ja:"学歴", icon:GraduationCap},
  {id:"career", ko:"경력", en:"Work experience", ja:"職歴", icon:BriefcaseBusiness},
  {id:"project", ko:"프로젝트·활동", en:"Projects & activities", ja:"プロジェクト・活動", icon:FolderOpen},
];

/** 일본 지원서에서 흔히 쓰는 항목 이름. 사용자가 어느 칸에 들어갈 글인지 알아보게 한다. */
function term(field: TranslationField) {
  const key = field.path.split(".").pop();
  const career = field.section === "career";
  return ({body:"自己PR", motivation:"志望動機", name:"氏名", kana:"フリガナ", school:"学校名", major:"学部・学科",
    title:career ? "会社名" : "プロジェクト名", role:career ? "職種・役職" : "役割", period:"期間",
    action:"担当業務", result:"実績・成果"} as Record<string, string>)[key ?? ""] ?? "";
}

export function JapaneseResume({record}: {record: ResumeRecord}) {
  const t = useCopy();
  const version = useJapaneseVersion();
  const conversion = useJapaneseConversion();
  const [consent, setConsent] = useState(false);
  const [persisted, setPersisted] = useState(true);
  const [notice, setNotice] = useState("");
  const summary = summarize(record, version);
  const pendingAi = aiPending(record, version);
  const reading = suggestKana(record.profile.name);

  function edit(field: TranslationField, value: string) {
    setPersisted(changeJapanese(current => setJapanese(current, field.path, value, field.text)).saved);
  }
  function suggestName() {
    setPersisted(changeJapanese(current => setJapanese(setJapanese(current, "profile.name", reading, record.profile.name),
      "profile.kana", reading, record.profile.name)).saved);
  }
  async function convert() {
    setNotice("");
    const outcome = await conversion.convert(record, version);
    if (outcome.translated || outcome.named) setNotice(t(
      (outcome.translated ? outcome.translated + "개 항목을 일본어로 옮겼어요. " : "") + (outcome.named ? "이름 읽기를 제안했어요. " : "") + "제출하기 전에 꼭 확인하세요.",
      (outcome.translated ? "Translated " + outcome.translated + " fields. " : "") + (outcome.named ? "Suggested a name reading. " : "") + "Review them before you submit."));
  }

  function row(field: TranslationField) {
    const state = fieldState(field, version);
    const value = japaneseValue(version, field.path);
    const prose = field.kind === "prose";
    const input = {lang:"ja", value, onChange:(event: {target:{value:string}}) => edit(field, event.target.value),
      placeholder:field.path === "profile.kana" || field.path === "profile.name" ? reading : ""};
    return <div className="translation-row" key={field.path} data-state={state}>
      <div className="translation-source">
        <span>{t("한국어 원문", "Korean original")}</span>
        <p lang="ko">{field.text.trim() || t("원문 없음", "No original")}</p>
      </div>
      <label className="resume-field translation-target">
        <span>{t(field.label[0], field.label[1])} <small lang="ja">{term(field)}</small>
          {state === "stale" && <em className="translation-state" data-state="stale">{t("원문이 바뀌었어요", "Original changed")}</em>}
          {state === "missing" && <em className="translation-state" data-state="missing">{t("일본어 없음", "Not translated")}</em>}</span>
        {prose ? <textarea rows={4} {...input}/> : <input {...input}/>}
        {prose && <small className="translation-count">{Array.from(value).length.toLocaleString()}字</small>}
      </label>
    </div>;
  }

  function block(id: TranslationField["section"], content: ReactNode, action?: ReactNode) {
    const item = sections.find(section => section.id === id)!;
    const Icon = item.icon;
    return <section key={id} className="editor-block" aria-labelledby={"ja-" + id + "-heading"}>
      <div className="block-heading"><div><Icon size={21} aria-hidden="true"/>
        <h2 id={"ja-" + id + "-heading"}>{t(item.ko, item.en)} <small lang="ja">{item.ja}</small></h2></div>{action}</div>
      <div className="block-body translation-list">{content}</div>
    </section>;
  }

  const fields = summary.fields;
  const entries = (kind: "career" | "project") => record.entries.filter(entry => fields.some(field => field.entry?.id === entry.id) && entry.kind === kind);
  const entryBlock = (kind: "career" | "project") => entries(kind).length > 0 && block(kind, entries(kind).map((entry, index) =>
    <div key={entry.id} className="translation-entry">
      <h3>{entry.title || (kind === "career" ? t("경력 ", "Experience ") : t("프로젝트·활동 ", "Project ")) + (index + 1)}</h3>
      {fields.filter(field => field.entry?.id === entry.id).map(row)}
    </div>));
  const counts = t(
    "일본어 " + summary.current + "개 · 원문이 바뀐 항목 " + summary.stale + "개 · 일본어가 없는 항목 " + summary.missing + "개",
    summary.current + " translated · " + summary.stale + " outdated · " + summary.missing + " not translated");
  return <div className="japanese-resume">
    <section className="japanese-status" aria-labelledby="japanese-status-heading">
      <div className="japanese-intro">
        <h2 id="japanese-status-heading"><Languages size={21} aria-hidden="true"/>{t("일본 지원용 이력서", "Résumé for Japanese applications")}</h2>
        <p>{t("일본 채용 사이트에 자동 작성할 때 이 일본어판을 써요. 경험 추가·삭제와 첨부는 한국어 원본에서 하고, 원본을 고치면 바뀐 항목에 표시가 생겨요.",
          "Japanese job sites are filled from this version. Add or remove experience and files in the Korean original; edited originals are flagged here.")}</p>
        <p className="japanese-counts" role="status">{counts}{persisted ? "" : t(" · 현재 탭에만 보관 중", " · Kept in this tab only")}</p>
      </div>
      <div className="japanese-actions">
        <button type="button" className="action-solid" disabled={conversion.busy || !summary.pending.length}
          onClick={() => pendingAi ? setConsent(true) : void convert()}>
          {conversion.busy ? t("변환 중…", "Translating…") : summary.pending.length ? t("일본어로 변환 · " + summary.pending.length + "개", "Translate · " + summary.pending.length) : t("변환할 항목이 없어요", "Nothing to translate")}
        </button>
        <span className="japanese-ai-note"><AiMark/>{t("AI가 옮긴 글은 제출 전에 확인하세요", "Review AI translations before submitting")}</span>
      </div>
      <ConversionMessage problem={conversion.problem}/>
      {notice && <p className="japanese-notice">{notice}</p>}
    </section>
    {block("introduction", fields.filter(field => field.section === "introduction").map(row))}
    {block("contact", <>
      {fields.filter(field => field.section === "contact").map(row)}
      <p className="translation-note">{t("영문 이름·생년월일·휴대폰 번호·이메일·주소·링크는 한국어 원본 값을 그대로 써요. 이름 읽기(フリガナ)는 AI를 쓰지 않고 이 기기에서 제안해요.",
        "English name, date of birth, phone, email, address and links come from the Korean original. The name reading (furigana) is suggested on this device without AI.")}</p>
    </>, reading && (japaneseValue(version, "profile.name") !== reading || japaneseValue(version, "profile.kana") !== reading) ?
      <button type="button" className="add-entry" onClick={suggestName}>{t("한글 이름으로 읽기 제안", "Suggest a reading")}</button> : undefined)}
    {block("education", fields.filter(field => field.section === "education").map(row))}
    {entryBlock("career")}
    {entryBlock("project")}
    {consent && <ConversionConsent count={pendingAi} onConfirm={convert} onDismiss={() => setConsent(false)}/>}
  </div>;
}
