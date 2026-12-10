"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useResumeRecord } from "@/lib/resume-store";
import { notifyCompleted, useCopy } from "./display-preferences";
import { applicationProfile, hasEntry } from "@/lib/experiences";
import { labels, profileKeys, sample } from "@/lib/resume";
import { localize, samples, summarize } from "@/lib/translated";
import { languageOf, type Language } from "@/lib/job-sites";
import { connect, countWords, draft, fillEmptyFields, overLimit, type ConnectedTarget, type Request, type Reply, type Source, type Proposal } from "@/lib/application-form";
import { aiPending, ConversionConsent, ConversionMessage, targetNames, useTranslation, versionNames } from "./translation-conversion";
import { useTranslatedVersion } from "@/lib/resume-store";
import { ConnectedApplication, useApplicationTargets } from "./connected-application";
import { Button } from "@/components/ui";
import { ConfirmationDialog } from "./confirmation-dialog";
import { AutofillConsent, destinationLabel } from "./autofill-consent";
import { Dropdown } from "./dropdown";

type Mode = "career" | "essay" | "ja" | "en" | "external";
type SampleWindow = Window & { accessIntroForm?: (request: Request) => Reply };

const modes: {id:Mode; label:string; en:string}[] = [
  {id:"external",label:"연결한 채용 사이트",en:"Connected site"}, {id:"career",label:"경력형 예시",en:"Career sample"}, {id:"essay",label:"자소서형 예시",en:"Essay sample"},
  {id:"ja",label:"일본 ES 예시",en:"Japanese ES sample"}, {id:"en",label:"영문 지원서 예시",en:"English application sample"},
];
const nameSources: Record<"ja" | "en", {value:Source; ko:string; en:string}[]> = {
  ja: [
    {value:"familyName", ko:"성(姓)", en:"Family name"}, {value:"givenName", ko:"이름(名)", en:"Given name"},
    {value:"familyKana", ko:"성 읽기(セイ)", en:"Family name reading"}, {value:"givenKana", ko:"이름 읽기(メイ)", en:"Given name reading"},
  ],
  en: [{value:"givenName", ko:"영문 이름(First name)", en:"First name"}, {value:"familyName", ko:"영문 성(Last name)", en:"Last name"}],
};

export function FormAssistant() {
  const {record, status} = useResumeRecord();
  const versions = {ja:useTranslatedVersion("ja").version, en:useTranslatedVersion("en").version};
  const conversions = {ja:useTranslation("ja"), en:useTranslation("en")};
  const experiences = record.entries.filter(hasEntry);
  const [entryId,setEntryId] = useState("");
  const selected = experiences.find(entry=>entry.id===entryId) || experiences[0];
  const own = experiences.length>0 || Object.values(applicationProfile(record,selected)).some(value => value.trim());
  const router = useRouter();
  const t = useCopy();
  const [mode, setMode] = useState<Mode>("external");
  const sites = useApplicationTargets(mode === "external");
  // 작성 언어: 자동이면 예시 양식·연결한 사이트·읽은 양식의 언어를 따른다.
  const [languageChoice, setLanguageChoice] = useState<"auto" | Language>("auto");
  const [formLanguage, setFormLanguage] = useState("");
  const [converting, setConverting] = useState(false);
  const [style, setStyle] = useState("업무 먼저");
  const [rows, setRows] = useState<Proposal[]>([]);
  const [host, setHost] = useState("");
  const [connection, setConnection] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [consent, setConsent] = useState<"sample" | "apply" | ConnectedTarget | null>(null);
  const selectedTarget = sites.targets.find(item => item.connection === sites.choice);
  const frame = useRef<HTMLIFrameElement>(null);
  function languageFor(detected: string): Language {
    if (languageChoice !== "auto") return languageChoice;
    if (mode !== "external") return mode === "ja" || mode === "en" ? mode : "ko";
    if (selectedTarget) return languageOf(selectedTarget, detected);
    return detected === "ja" || detected === "en" ? detected : "ko";
  }
  function profileFor(language: Language) {
    if (!own && mode !== "external") return language === "ko" ? sample : samples[language];
    const source = language === "ko" ? record : localize(record, versions[language], language);
    return applicationProfile(source, source.entries.find(entry => entry.id === selected?.id));
  }
  const language = languageFor(formLanguage);
  const current = profileFor(language);
  const translated = language === "ko" ? null : language;
  const conversion = conversions[translated ?? "ja"];
  const versionStatus = translated ? summarize(record, versions[translated], translated) : null;
  const versionPending = translated ? aiPending(record, versions[translated], translated) : 0;
  const titleEnglish = mode === "external" && languageChoice === "auto" && language === "en" && Boolean(selectedTarget?.title);

  useEffect(() => {
    function openGuideStep() {
      const step = window.location.hash;
      if (step === "#resume") router.replace("/dashboard");
      if (step === "#connect" || step === "#essay" || step === "#review") {
        setConsent(null);
        setRows([]);
        setNotice("");
        setMode(step === "#connect" ? "external" : "essay");
      }
    }
    openGuideStep();
    window.addEventListener("hashchange", openGuideStep);
    return () => window.removeEventListener("hashchange", openGuideStep);
  }, [router]);

  function invalidate() { setConsent(null); setRows([]); setHost(""); setConnection(""); setNotice(""); setFormLanguage(""); }
  async function run(request: Request) {
    if (mode === "external") return connect(request, t("아래 안내에 따라 플랫폼과 채용 사이트의 탭을 연결하세요.","Connect the workspace and application tabs using the instructions above."));
    const win = frame.current?.contentWindow as SampleWindow | null;
    if (!win?.accessIntroForm) throw new Error(t("예시 양식을 불러오는 중이에요.","The sample form is loading."));
    return win.accessIntroForm(request);
  }

  async function prepare(target?: ConnectedTarget) {
    if (mode === "external" && (!target || selectedTarget?.connection !== target.connection)) {
      setNotice(t("검토할 지원서 탭을 연결하고 다시 선택하세요.", "Connect and select the application to review."));
      return;
    }
    setBusy(true);
    invalidate();
    try {
      if (!own && mode === "external") throw new Error(t("내 이력서 탭에서 이력서를 먼저 작성하세요.","Write your résumé in the My résumé tab first."));
      const form = await run({op:"read", connection:target?.connection});
      if (target && form.connection !== target.connection) throw new Error(t("지원서 연결이 바뀌었어요.", "The application connection changed."));
      setFormLanguage(form.lang || "");
      const profile = profileFor(languageFor(form.lang || ""));
      const next = form.fields.map(field => {
        const after = draft(field, profile, style);
        return {...field, after, selected: Boolean(after && !field.value && !overLimit(field, after))};
      });
      setRows(next); setHost(form.host); setConnection(form.connection || "");
      setNotice(next.length ? t("기존 답변을 바꾸려면 해당 칸을 선택하세요.","Select an existing answer explicitly to replace it.") : t("이 화면에서 지원하는 입력칸을 찾지 못했어요.","No supported fields were found on this page."));
    } catch (error) { setNotice(error instanceof Error ? error.message : "양식을 읽지 못했어요."); }
    finally { setBusy(false); }
  }

  async function apply() {
    if (mode === "external" && (!selectedTarget || selectedTarget.connection !== connection)) {
      invalidate();
      setNotice(t("지원서가 바뀌었어요. 문항을 다시 검토하세요.", "The application changed. Review its fields again."));
      return;
    }
    setBusy(true);
    try {
      const changes = rows.filter(row => row.selected).map(row => ({key:row.key, before:row.value, after:row.after}));
      const result = await run({op:"apply", changes, connection});
      if (result.applied?.length) notifyCompleted(t("채용 양식에 선택한 항목을 입력했어요.","Selected fields have been filled."));
      setRows([]);
      const count = result.applied?.length || 0;
      const skipped = result.skipped?.length || 0;
      setNotice(t(count + "개 항목을 입력했어요.", "Filled " + count + " fields.") + (skipped
        ? t(" 내용이나 분량이 달라 " + skipped + "개는 건너뛰었어요.", " Skipped " + skipped + " changed or over-limit fields.")
        : t(" 지원서에서 확인하세요.", " Check the application tab.")));
    } catch (error) { setNotice(error instanceof Error ? error.message : "입력 결과를 확인하지 못했어요. 양식을 다시 읽어 주세요."); setRows([]); }
    finally { setBusy(false); }
  }

  async function fillSample() {
    setBusy(true);
    invalidate();
    try {
      const result = await fillEmptyFields(run, translated && own ? localize(record, versions[translated], translated) : record, undefined, current, style);
      setNotice(t(result.filled + "개 입력 · 기존 답변 " + result.existing + "개 유지 · 직접 확인 " + result.review + "개",
        result.filled + " filled · " + result.existing + " existing · " + result.review + " need review"));
    } catch (error) { setNotice(error instanceof Error ? error.message : t("예시 입력에 실패했어요.", "Could not fill the sample.")); }
    finally { setBusy(false); }
  }

  function edit(key: string, patch: Partial<Proposal>) {
    setRows(previous => previous.map(row => row.key === key ? {...row, ...patch} : row));
  }
  const chosen = rows.filter(row => row.selected);
  const replacements = chosen.filter(row => row.value && row.value !== row.after);
  const target = mode === "external" ? (selectedTarget ? destinationLabel(selectedTarget) : host) :
    (mode === "career" ? t("경력형 예시 지원서", "Career sample form") : mode === "ja" ? t("일본 ES 예시 지원서", "Japanese ES sample form") :
      mode === "en" ? t("영문 지원서 예시", "English application sample") :
      t("자소서형 예시 지원서", "Essay sample form"));
  const sources: {value:Source;label:string}[] = [
    {value:"choose", label:t("직접 작성","Write manually")},
    ...profileKeys.filter(key => language === "ja" || key !== "kana").map(key => ({value:key, label:t(labels[key][0],labels[key][1])})),
    {value:"address", label:t("주소 전체","Full address")},
    {value:"residence", label:t("거주지(시·도 시·군·구)","Residence (province, district)")},
    ...(translated ? nameSources[translated].map(item => ({value:item.value, label:t(item.ko, item.en)})) : []),
    {value:"experience", label:t("내가 한 일과 성과","Responsibilities and achievements")},
  ];
  async function convert() {
    if (!translated) return;
    const outcome = await conversion.convert(record, versions[translated]);
    setRows([]);
    if (outcome.translated || outcome.named) setNotice(t(outcome.translated + "개 항목을 " + targetNames[translated][0] + "로 옮겼어요. 문항을 다시 검토하세요.", "Translated " + outcome.translated + " fields. Review the fields again."));
  }
  return (
    <div lang={t("ko","en")} className="workspace-page flex min-w-0 flex-col gap-5">
      <header className="work-heading"><div><h1>{t("채용 양식에 작성","Fill an application")}</h1>
        <p>{t("로그인한 지원서 탭을 연결해 빈칸을 자동 작성하고, 기존 답변은 문항별로 수정하세요.","Connect a signed-in application to fill empty fields or review edits to existing answers.")}</p></div>
      </header>
      <div className="source-strip"><strong>{t("내 이력서","My résumé")}</strong>
        <span>{status === "loading" ? t("불러오는 중…","Loading…") : own ? t("저장한 이력서 사용 중","Using your saved résumé") : t("아직 작성한 이력서가 없어요.","Your résumé is empty.")}</span>
        <Link href="/dashboard" className="text-action">{own ? t("이력서 편집","Edit résumé") : t("이력서 작성","Write résumé")}</Link>
      </div>
      <section className="sheet p-5 sm:p-7">
        <h2 className="mb-3 text-xl font-semibold">{t("대상 양식","Application form")}</h2>
        <div role="group" aria-label={t("대상 양식","Application form")} className="flex flex-wrap gap-2">
          {modes.map(item => <Button key={item.id} disabled={busy} variant={mode === item.id ? "primary" : "secondary"} aria-pressed={mode === item.id}
            onClick={() => { if (mode !== item.id) { setMode(item.id); setReady(false); invalidate(); } }}>{t(item.label,item.en)}</Button>)}
        </div>
        {mode === "external" ? <div id="connect" className="my-4"><ConnectedApplication record={record} sites={sites}/></div> : <div id={mode} className="my-4">
          <p className="mb-2 text-sm text-ink-soft">{own ? t("저장한 이력서를 사용해요.","Using your saved résumé.") : t("가상의 인턴 경험으로 체험해 보세요.","Try it with a fictional internship.")}
            {mode === "ja" && " " + t("일본 채용 사이트에서 흔히 보는 칸(氏名·フリガナ·自己PR·志望動機)으로 만든 예시예요.", "Built from fields common on Japanese job sites (氏名, フリガナ, 自己PR, 志望動機).")}
            {mode === "en" && " " + t("Greenhouse·Lever 같은 글로벌 채용 양식에서 흔히 보는 칸(First name·Last name·Why do you want to join?)으로 만든 예시예요.", "Built from fields common on global application forms such as Greenhouse and Lever.")}</p>
          <iframe key={mode} ref={frame} onLoad={() => setReady(true)} title={t("대상 지원서 예시","Sample application")} src={"/bridge/sample-" + mode + ".html"}
            className="h-[22rem] w-full rounded-control border border-rule-strong" />
        </div>}
      {experiences.length>0 && <div className="apply-experience">
        <label id="review-experience-label" htmlFor="review-experience">{t("검토할 경험","Experience to review")}</label>
        <Dropdown id="review-experience" value={selected?.id || ""} disabled={busy}
          options={experiences.map((entry,index)=>({value:entry.id, label:entry.title || t("경험 ","Experience ")+(index+1)}))}
          onChange={value=>{setEntryId(value); invalidate();}}/>
      </div>}
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">
          <label id="writing-language-label" htmlFor="writing-language">{t("작성 언어","Writing language")}</label>
          <Dropdown id="writing-language" value={languageChoice} disabled={busy} onChange={value=>{setLanguageChoice(value as "auto" | Language); setRows([]);}}
            options={[
              {value:"auto", label:t("자동 · ","Auto · ") + (translated ? t(targetNames[translated][0], targetNames[translated][1]) : t("한국어","Korean"))},
              {value:"ko", label:t("한국어 원본","Korean original")},
              {value:"ja", label:t("일본어판","Japanese version")},
              {value:"en", label:t("영문판","English version")},
            ]}/>
        </div>
        {titleEnglish && <p className="mb-3 text-sm text-ink-soft">{t("공고 제목이 영어라 영문판으로 작성해요. 한국어로 쓰려면 작성 언어를 바꾸세요.","The posting title is in English, so the English version is used. Change the writing language to use Korean.")}</p>}
        {translated && versionStatus && own && <div className="japanese-strip">
          <span>{t(versionNames[translated][0] + "으로 작성해요","Using the " + versionNames[translated][1])} · {t(targetNames[translated][0] + " " + versionStatus.current + "개 · 원문이 바뀐 항목 " + versionStatus.stale + "개 · " + targetNames[translated][0] + "가 없는 항목 " + versionStatus.missing + "개",
            versionStatus.current + " translated · " + versionStatus.stale + " outdated · " + versionStatus.missing + " not translated")}</span>
          {versionStatus.pending.length > 0 && <button type="button" className="text-action" disabled={busy || conversion.busy}
            onClick={()=>versionPending ? setConverting(true) : void convert()}>{conversion.busy ? t("변환 중…","Translating…") : t(targetNames[translated][0] + "로 변환","Translate into " + targetNames[translated][1])}</button>}
          <Link href={"/dashboard?view=" + translated} className="text-action">{t(versionNames[translated][0] + " 편집","Edit the " + versionNames[translated][1])}</Link>
          <ConversionMessage problem={conversion.problem} target={translated}/>
        </div>}
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <label id="writing-style-label" htmlFor="writing-style">{t("작성·수정 요청","Writing style")}</label>
          <Dropdown id="writing-style" value={style} disabled={busy} onChange={value=>{setStyle(value); invalidate();}}
            options={[
              {value:"업무 먼저", label:t("업무 먼저","Responsibilities first")},
              {value:"성과 먼저", label:t("성과 먼저","Achievements first")},
              {value:"성과만 간결하게", label:t("성과만 간결하게","Achievements only")},
              {value:"기존 답변에 성과 보강", label:t("기존 답변에 성과 보강","Add achievements to existing text")},
            ]}/>
        </div>
        {mode !== "external" && <Button variant="primary" className="mt-4 mr-2" disabled={busy || !ready} onClick={()=>setConsent("sample")}>{t("빈칸 자동 작성","Autofill empty fields")}</Button>}
        <Button id="review" variant="secondary" className="mt-4" disabled={busy || (mode !== "external" && !ready) || (mode === "external" && sites.paired && !sites.choice)}
          onClick={()=>mode === "external" && selectedTarget ? setConsent(selectedTarget) : void prepare()}>{t("문항별 검토·수정","Review and edit fields")}</Button>
      </section>
      {rows.length > 0 && (mode !== "external" || !sites.paired || connection === sites.choice) && <section className="sheet p-5 sm:p-7">
        <h2 className="text-xl font-semibold">{t("입력 전 검토","Review proposed changes")}</h2>
        <p className="mt-1 text-sm text-ink-soft">{mode === "external" ? host : t("예시 지원서","Sample form")} · {t("제안을 편집하고 입력할 칸을 선택하세요.","Edit each suggestion and select the fields to fill.")}</p>
        <div className="mt-4 divide-y divide-rule">
          {rows.map((row, index) => <div key={row.key} className="py-4">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={row.selected} disabled={busy} onChange={e => edit(row.key,{selected:e.target.checked})} />{row.label}</label>
            <p className="my-2 whitespace-pre-wrap text-sm text-ink-soft">{t("기존 내용","Current value")} · {row.value || t("빈 칸","Empty")}</p>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              <label id={"source-"+index+"-label"} htmlFor={"source-"+index}>{t("사용할 이력","Résumé source")}</label>
              <Dropdown id={"source-"+index} value={row.kind} disabled={busy} options={sources}
                onChange={kind => edit(row.key, {kind, after: draft({...row, kind}, current, style), selected: false})}/>
            </div>
            <textarea aria-label={row.label + t(" 제안"," suggestion")} rows={2} value={row.after} disabled={busy} onChange={e => edit(row.key,{after:e.target.value})} className="w-full rounded-control border border-rule-strong p-2" />
            {row.max >= 0 && <p className="text-xs text-ink-soft">{row.after.length} / {row.max} {t("자","characters")} {row.after.length > row.max && t("· 입력 한도 초과","· Over limit")}</p>}
            {row.maxWords !== undefined && <p className="text-xs text-ink-soft">{countWords(row.after)} / {row.maxWords} words {countWords(row.after) > row.maxWords && t("· 입력 한도 초과","· Over limit")}</p>}
          </div>)}
        </div>
        <Button variant="primary" onClick={()=>setConsent("apply")} disabled={busy || !chosen.length || chosen.some(r=> !r.after.trim() || overLimit(r, r.after))}>{t("선택한 " + chosen.length + "개 항목 입력","Fill " + chosen.length + " selected fields")}</Button>
      </section>}
      {consent === "apply" && <ConfirmationDialog title={replacements.length ? t("기존 답변을 바꿀까요?", "Replace existing answers?") : t("선택한 답변을 입력할까요?", "Fill the selected answers?")}
        description={t("‘"+target+"’에 선택한 "+chosen.length+"개 항목을 입력합니다.", "Fill "+chosen.length+" selected fields in “"+target+"”.") +
          (replacements.length ? t(" 이 중 "+replacements.length+"개의 기존 답변이 바뀝니다.", " This replaces "+replacements.length+" existing answers.") : "") +
          t(" 최종 제출은 직접 합니다.", " You review and submit the application yourself.")}
        confirmLabel={t("동의하고 입력","Allow and fill")} fallbackFocusId="review" onConfirm={apply} onDismiss={()=>setConsent(null)}/>}
      {consent === "sample" && <AutofillConsent destination={target} onConfirm={fillSample} onDismiss={()=>setConsent(null)}/>}
      {converting && translated && <ConversionConsent count={versionPending} target={translated} onConfirm={convert} onDismiss={()=>setConverting(false)}/>}
      {consent && typeof consent === "object" && <ConfirmationDialog title={t("지원서 문항을 읽을까요?", "Read the application fields?")}
        description={t("‘"+destinationLabel(consent)+"’의 문항과 기존 답변을 읽어 Intro에서 입력할 내용을 미리 보여드립니다.",
          "Read the questions and existing answers in “"+destinationLabel(consent)+"” to preview suggested entries in Intro.")}
        confirmLabel={t("동의하고 문항 읽기", "Allow and read")} onConfirm={()=>prepare(consent)} onDismiss={()=>setConsent(null)}/>}
      <p role="status" className="text-sm font-medium text-ink">{busy ? t("처리 중이에요…","Working…") : notice}</p>
    </div>
  );
}
