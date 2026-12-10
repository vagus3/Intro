"use client";

import { useState, type ReactNode } from "react";
import { BriefcaseBusiness, FileText, FolderOpen, GraduationCap, Languages, UserRound, type LucideIcon } from "lucide-react";
import type { ResumeRecord } from "@/lib/experiences";
import { suggestKana } from "@/lib/japanese";
import { englishName, fieldState, setTranslated, summarize, translatedValue, type Target, type TranslationField } from "@/lib/translated";
import { aiPending, ConversionConsent, ConversionMessage, targetNames, useTranslation } from "./translation-conversion";
import { changeTranslated, updateProfile, useTranslatedVersion } from "@/lib/resume-store";
import { useCopy } from "./display-preferences";
import { AiMark } from "./ui";

const sections: {id: TranslationField["section"]; ko: string; en: string; term: Record<Target, string>; icon: LucideIcon}[] = [
  {id:"introduction", ko:"자기소개", en:"Personal statement", term:{ja:"自己PR・志望動機", en:"Summary · Motivation"}, icon:FileText},
  {id:"contact", ko:"이름", en:"Name", term:{ja:"氏名・フリガナ", en:"First name · Last name"}, icon:UserRound},
  {id:"education", ko:"학력", en:"Education", term:{ja:"学歴", en:"Education"}, icon:GraduationCap},
  {id:"career", ko:"경력", en:"Work experience", term:{ja:"職歴", en:"Work experience"}, icon:BriefcaseBusiness},
  {id:"project", ko:"프로젝트·활동", en:"Projects & activities", term:{ja:"プロジェクト・活動", en:"Projects"}, icon:FolderOpen},
];

/** 그 나라 지원서에서 흔히 쓰는 항목 이름. 사용자가 어느 칸에 들어갈 글인지 알아보게 한다. */
function term(field: TranslationField, target: Target) {
  const key = field.path.split(".").pop();
  const career = field.section === "career";
  const terms: Record<Target, Record<string, string>> = {
    ja: {body:"自己PR", motivation:"志望動機", name:"氏名", kana:"フリガナ", school:"学校名", major:"学部・学科",
      title:career ? "会社名" : "プロジェクト名", role:career ? "職種・役職" : "役割", period:"期間",
      action:"担当業務", result:"実績・成果"},
    en: {body:"Summary", motivation:"Why this company", school:"School", major:"Field of study",
      title:career ? "Company" : "Project", role:career ? "Job title" : "Role", period:"Dates",
      action:"Responsibilities", result:"Achievements"},
  };
  return terms[target][key ?? ""] ?? "";
}
const lengthOf = (value: string, target: Target) => target === "ja" ? Array.from(value).length.toLocaleString() + "字"
  : (value.trim() ? value.trim().split(/\s+/).length : 0).toLocaleString() + " words";

export function TranslatedResume({record, target}: {record: ResumeRecord; target: Target}) {
  const t = useCopy();
  const {version, sync} = useTranslatedVersion(target);
  const conversion = useTranslation(target);
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState("");
  const summary = summarize(record, version, target);
  const pendingAi = aiPending(record, version, target);
  const reading = target === "ja" ? suggestKana(record.profile.name) : "";
  const english = englishName(record.profile);
  const [languageKo] = targetNames[target];

  function edit(field: TranslationField, value: string) {
    changeTranslated(target, current => setTranslated(current, field.path, value, field.text));
  }
  function suggestName() {
    changeTranslated(target, current => setTranslated(setTranslated(current, "profile.name", reading, record.profile.name),
      "profile.kana", reading, record.profile.name));
  }
  function saveSuggestedEnglish() {
    updateProfile("nameEnGiven", english.given);
    updateProfile("nameEnFamily", english.family);
  }
  async function convert() {
    setNotice("");
    const outcome = await conversion.convert(record, version);
    if (outcome.translated || outcome.named) setNotice(t(
      (outcome.translated ? outcome.translated + "개 항목을 " + languageKo + "로 옮겼어요. " : "") + (outcome.named ? "이름 읽기를 제안했어요. " : "") + "제출하기 전에 꼭 확인하세요.",
      (outcome.translated ? "Translated " + outcome.translated + " fields. " : "") + (outcome.named ? "Suggested a name reading. " : "") + "Review them before you submit."));
  }

  function row(field: TranslationField) {
    const state = fieldState(field, version);
    const value = translatedValue(version, field.path);
    const prose = field.kind === "prose";
    const input = {lang:target, value, onChange:(event: {target:{value:string}}) => edit(field, event.target.value),
      placeholder:field.path === "profile.kana" || field.path === "profile.name" ? reading : ""};
    return <div className="translation-row" key={field.path} data-state={state}>
      <div className="translation-source">
        <span>{t("한국어 원문", "Korean original")}</span>
        <p lang="ko">{field.text.trim() || t("원문 없음", "No original")}</p>
      </div>
      <label className="resume-field translation-target">
        <span>{t(field.label[0], field.label[1])} <small lang={target}>{term(field, target)}</small>
          {state === "stale" && <em className="translation-state" data-state="stale">{t("원문이 바뀌었어요", "Original changed")}</em>}
          {state === "missing" && <em className="translation-state" data-state="missing">{t(languageKo + " 없음", "Not translated")}</em>}</span>
        {prose ? <textarea rows={4} {...input}/> : <input {...input}/>}
        {prose && <small className="translation-count">{lengthOf(value, target)}</small>}
      </label>
    </div>;
  }

  function block(id: TranslationField["section"], content: ReactNode, action?: ReactNode) {
    const item = sections.find(section => section.id === id)!;
    const Icon = item.icon;
    return <section key={id} className="editor-block" aria-labelledby={target + "-" + id + "-heading"}>
      <div className="block-heading"><div><Icon size={21} aria-hidden="true"/>
        <h2 id={target + "-" + id + "-heading"}>{t(item.ko, item.en)} <small lang={target}>{item.term[target]}</small></h2></div>{action}</div>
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
    languageKo + " " + summary.current + "개 · 원문이 바뀐 항목 " + summary.stale + "개 · " + languageKo + "가 없는 항목 " + summary.missing + "개",
    summary.current + " translated · " + summary.stale + " outdated · " + summary.missing + " not translated");
  return <div className="japanese-resume">
    <section className="japanese-status" aria-labelledby="japanese-status-heading">
      <div className="japanese-intro">
        <h2 id="japanese-status-heading"><Languages size={21} aria-hidden="true"/>{target === "ja" ? t("일본 지원용 이력서", "Résumé for Japanese applications") : t("영어 지원용 이력서", "Résumé for English applications")}</h2>
        <p>{target === "ja" ? t("일본 채용 사이트에 자동 작성할 때 이 일본어판을 써요. 경험 추가·삭제와 첨부는 한국어 원본에서 하고, 원본을 고치면 바뀐 항목에 표시가 생겨요.",
          "Japanese job sites are filled from this version. Add or remove experience and files in the Korean original; edited originals are flagged here.")
          : t("영어 공고(Greenhouse·Lever·Workday·LinkedIn, 원티드·잡코리아 영어 공고 등)에 자동 작성할 때 이 영문판을 써요. 경험 추가·삭제와 첨부는 한국어 원본에서 하고, 원본을 고치면 바뀐 항목에 표시가 생겨요.",
          "English postings (Greenhouse, Lever, Workday, LinkedIn and English postings on Korean sites) are filled from this version. Add or remove experience and files in the Korean original; edited originals are flagged here.")}</p>
        <p className="japanese-counts" role="status">{counts}{sync === "memory" ? t(" · 현재 탭에만 보관 중", " · Kept in this tab only") : ""}</p>
      </div>
      <div className="japanese-actions">
        <button type="button" className="action-solid" disabled={conversion.busy || !summary.pending.length}
          onClick={() => pendingAi ? setConsent(true) : void convert()}>
          {conversion.busy ? t("변환 중…", "Translating…") : summary.pending.length ? t(languageKo + "로 변환 · " + summary.pending.length + "개", "Translate · " + summary.pending.length) : t("변환할 항목이 없어요", "Nothing to translate")}
        </button>
        <span className="japanese-ai-note"><AiMark/>{t("AI가 옮긴 글은 제출 전에 확인하세요", "Review AI translations before submitting")}</span>
      </div>
      <ConversionMessage problem={conversion.problem} target={target}/>
      {notice && <p className="japanese-notice">{notice}</p>}
    </section>
    {block("introduction", fields.filter(field => field.section === "introduction").map(row))}
    {target === "ja" ? block("contact", <>
      {fields.filter(field => field.section === "contact").map(row)}
      <p className="translation-note">{t("영문 이름·생년월일·휴대폰 번호·이메일·주소·링크는 한국어 원본 값을 그대로 써요. 이름 읽기(フリガナ)는 AI를 쓰지 않고 이 기기에서 제안해요.",
        "English name, date of birth, phone, email, address and links come from the Korean original. The name reading (furigana) is suggested on this device without AI.")}</p>
    </>, reading && (translatedValue(version, "profile.name") !== reading || translatedValue(version, "profile.kana") !== reading) ?
      <button type="button" className="add-entry" onClick={suggestName}>{t("한글 이름으로 읽기 제안", "Suggest a reading")}</button> : undefined)
    : block("contact", <>
      <dl className="english-name">
        <div><dt lang="en">First name</dt><dd lang="en">{english.given || "–"}</dd></div>
        <div><dt lang="en">Last name</dt><dd lang="en">{english.family || "–"}</dd></div>
      </dl>
      <p className="translation-note">{english.suggested
        ? t("인적 사항에 영문 이름이 없어서 한글 이름으로 제안했어요(이 기기에서 계산). 여권에 적힌 영문 이름과 다르면 한국어 원본의 인적 사항에서 고치세요.",
          "No English name in your personal details, so this was suggested from your Korean name on this device. If it differs from your passport, edit it in the Korean original.")
        : t("영문 이름은 한국어 원본의 인적 사항에 적은 값을 써요. 생년월일·휴대폰 번호·이메일·주소·링크도 원본 값을 그대로 써요.",
          "Your English name comes from the personal details in the Korean original, as do your date of birth, phone, email, address and links.")}</p>
    </>, english.suggested ? <button type="button" className="add-entry" onClick={saveSuggestedEnglish}>{t("이 이름으로 저장", "Save this name")}</button> : undefined)}
    {block("education", fields.filter(field => field.section === "education").map(row))}
    {entryBlock("career")}
    {entryBlock("project")}
    {consent && <ConversionConsent count={pendingAi} target={target} onConfirm={convert} onDismiss={() => setConsent(false)}/>}
  </div>;
}
