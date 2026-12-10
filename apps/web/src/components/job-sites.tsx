"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, Pencil } from "lucide-react";
import { Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { connect, type ConnectedTarget } from "@/lib/application-form";
import { summarize } from "@/lib/translated";
import { countries, englishTitle, languageOf, siteOf as findSite, sites, type Language, type Site } from "@/lib/job-sites";
import { fillConnectedApplication, hasResumeContent, useApplicationTargets } from "./connected-application";
import { useCopy } from "./display-preferences";
import { Dropdown } from "./dropdown";
import { useResumeRecord } from "@/lib/resume-store";
import { useVariantsSnapshot } from "@/lib/vault-store";
import { matchVariant, tailoredRecord, type ResumeVariant } from "@/lib/resume-variants";
import { AutofillConsent, destinationLabel } from "./autofill-consent";
import { ConfirmationDialog } from "./confirmation-dialog";
import { aiPending, ConversionMessage, targetNames, useLocalizedResume } from "./translation-conversion";
import { AccountSites, useAccountSummary, useAccountSync } from "./job-site-accounts";

type Journey = {siteId:string; id:string; stage:"portal" | "target"};
const other: Site = {id:"other", name:"기타 지원서", en:"Other applications", local:"", domain:"", url:"", country:"", language:"ko", description:"", descriptionEn:"",
  account:"none", accountName:"", accountNameEn:"", accountNote:"", accountNoteEn:"", home:"", signup:"", login:""};
type View = "write" | "accounts";

function siteOf(target: ConnectedTarget) {
  return findSite(target) ?? other;
}

/** 채용 사이트: 지원서 작성 탭과 가입·로그인 탭. ?view=accounts가 가입·로그인 탭이다. */
export function JobSites() {
  return <Suspense fallback={<JobSitesPage view="write"/>}><QueryJobSites/></Suspense>;
}

function QueryJobSites() {
  return <JobSitesPage view={useSearchParams().get("view") === "accounts" ? "accounts" : "write"}/>;
}

function JobSitesPage({view}: {view: View}) {
  const t = useCopy();
  const router = useRouter();
  const pathname = usePathname();
  const connection = useApplicationTargets();
  useAccountSync(connection.accounts);
  const summary = useAccountSummary();
  function show(next: View) {
    if (next !== view) router.replace(next === "write" ? pathname : pathname + "?view=" + next, {scroll:false});
  }
  return <div className="workspace-page job-directory" lang={t("ko","en")}>
    <header className="work-heading"><div><h1>{t("채용 사이트", "Job sites")}</h1>
      <p>{view === "write" ? t("지원할 사이트를 고르세요. 작성 버튼을 누르면 저장한 이력서로 해당 지원서의 빈칸을 채웁니다.",
        "Choose a job site. Select Write to fill the application’s empty fields with your saved résumé.") :
        t("채용 사이트마다 미리 가입하고 로그인해 두면, 지원서를 열었을 때 바로 작성할 수 있어요.",
          "Join and sign in to each job site ahead of time so applications are ready to fill when you open them.")}</p></div></header>
    <div className="language-switch view-switch" role="group" aria-label={t("채용 사이트 화면", "Job site views")}>
      <button type="button" aria-pressed={view === "write"} onClick={() => show("write")}>{t("지원서 작성", "Fill applications")}</button>
      <button type="button" aria-pressed={view === "accounts"} onClick={() => show("accounts")}>{t("가입·로그인", "Sign-ups")}
        <span className="switch-count" aria-label={t(summary.total + "곳 중 " + summary.joined + "곳 가입", summary.joined + " of " + summary.total + " joined")}>{summary.joined}/{summary.total}</span></button>
    </div>
    <ApplicationSites connection={connection} hidden={view !== "write"}/>
    <AccountSites connection={connection} hidden={view !== "accounts"}/>
  </div>;
}

function ApplicationSites({connection, hidden}: {connection: ReturnType<typeof useApplicationTargets>; hidden: boolean}) {
  const {record, status} = useResumeRecord();
  const t = useCopy();
  const {paired, targets, refresh} = connection;
  const [choices, setChoices] = useState<Record<string,string>>({});
  const [pending, setPending] = useState<Journey | null>(null);
  const journey = useRef<Journey | null>(null);
  const writing = useRef(false);
  const [busy, setBusy] = useState("");
  const [consent, setConsent] = useState<{site:Site;target?:ConnectedTarget} | null>(null);
  const [language, setLanguage] = useState<Language>("ja");
  const [notice, setNotice] = useState<{siteId:string; text:string; conversion:false | "ja" | "en"}>({siteId:"", text:"", conversion:false});
  const localized = useLocalizedResume();
  const variantSnap = useVariantsSnapshot();
  const variants: ResumeVariant[] = variantSnap.status === "ready" ? variantSnap.value : [];
  const [resumeChoice, setResumeChoice] = useState("");
  const hasResume = hasResumeContent(record);
  const versionStatus = {ja:summarize(record, localized.versions.ja, "ja"), en:summarize(record, localized.versions.en, "en")};
  const groups = [
    ...countries.map(country => ({id:country.id, title:t(country.ko + " 채용 사이트", "Job sites in " + country.en),
      cards:sites.filter(site => site.country === country.id)})),
    ...(targets.some(target => siteOf(target) === other) ? [{id:"other", title:t("직접 연결한 지원서", "Applications you connected"), cards:[other]}] : []),
  ];

  function ask(site: Site, target?: ConnectedTarget) {
    // 일본·영어 공고는 그 언어로 작성을 먼저 권한다. 확인 창에서 한국어 원본으로 바꿀 수 있다.
    if (target) setLanguage(languageOf(target));
    // 지원서 제목에 회사명이 있는 공고별 이력서를 먼저 골라 둔다(확인 창에서 바꿀 수 있음).
    setResumeChoice(target ? matchVariant(variants, target.title) : "");
    setConsent({site, target});
  }

  function setJourney(next: Journey | null) {
    journey.current = next;
    setPending(next);
  }

  async function write(siteId: string, target: ConnectedTarget, writingLanguage: Language, variantId = "") {
    if (writing.current) return;
    if (!targets.some(item => item.connection === target.connection)) {
      setNotice({siteId, text:t("지원서 연결이 바뀌었어요. 작성할 공고를 다시 선택하세요.", "The connection changed. Select the posting again."), conversion:false});
      return;
    }
    if (!hasResume) {
      setNotice({siteId, text:t("내 이력서를 먼저 작성하세요.", "Write your résumé first."), conversion:false});
      return;
    }
    writing.current = true;
    setBusy(siteId);
    setNotice({siteId, text:"", conversion:false});
    try {
      // 공고별 이력서는 한국어로 쓸 때만 덮는다(번역판은 기본 이력서 기준).
      const variant = writingLanguage === "ko" ? variants.find(item => item.id === variantId) : undefined;
      const source = variant ? tailoredRecord(record, variant) : record;
      const prepared = await localized.prepare(source, writingLanguage);
      if (!prepared) {
        const failed = writingLanguage === "en" ? "en" : "ja";
        setNotice({siteId, text:t(targetNames[failed][0] + "로 변환하지 못해 작성하지 않았어요.", "Nothing was filled because the " + targetNames[failed][1] + " translation failed."), conversion:failed});
        return;
      }
      const result = await fillConnectedApplication(prepared.record, target, t);
      let text = result.message;
      if (variant && result.total) text += t(" (공고별 이력서: " + variant.company + ")", " (tailored résumé: " + variant.company + ")");
      if (prepared.skipped) text += t(" 변환하지 못한 " + prepared.skipped + "개 항목은 비워 뒀어요.", " Left " + prepared.skipped + " untranslated fields empty.");
      if (result.total) {
        try { await connect({op:"open", connection:target.connection}, t("지원서 탭을 직접 확인하세요.", "Check the application tab.")); }
        catch { text += t(" 지원서 탭을 직접 확인하세요.", " Check the application tab."); }
      }
      setNotice({siteId, text, conversion:false});
    } catch (error) {
      setNotice({siteId, text:error instanceof Error ? error.message : t("지원서를 다시 연결하세요.", "Reconnect the application."), conversion:false});
      void refresh();
    } finally {
      writing.current = false;
      setBusy("");
    }
  }

  const advance = useEffectEvent(async () => {
    const current = journey.current;
    if (!current || !paired) return;
    if (current.stage === "portal") {
      const connected = targets.filter(target => siteOf(target).id === current.siteId);
      if (connected.length) {
        setJourney(null);
        if (connected.length === 1) ask(siteOf(connected[0]), connected[0]);
        else setNotice({siteId:current.siteId, text:t("작성할 공고를 선택하세요.", "Select the posting you want to fill."), conversion:false});
        return;
      }
      setJourney({...current, stage:"target"});
      try {
        await connect({op:"launch", siteId:current.siteId, launchId:current.id},
          t("채용 사이트를 열지 못했어요. 연결 확장을 다시 확인하세요.", "Could not open the job site. Reconnect the extension."));
      } catch (error) {
        if (journey.current?.id !== current.id) return;
        setJourney(null);
        setNotice({siteId:current.siteId, text:error instanceof Error ? error.message : t("채용 사이트를 다시 여세요.", "Reopen the job site."), conversion:false});
      }
      return;
    }
    const target = targets.find(item => item.launchId === current.id && item.siteId === current.siteId);
    if (target) {
      setJourney(null);
      ask(siteOf(target), target);
    }
  });
  useEffect(() => { void advance(); }, [paired, targets, pending]);

  const expire = useEffectEvent((id: string) => {
    if (journey.current?.id !== id) return;
    setNotice({siteId:journey.current.siteId, text:t("연결 대기가 끝났어요. 작성 버튼을 눌러 다시 시작하세요.", "Connection timed out. Select Write to try again."), conversion:false});
    setJourney(null);
  });
  const pendingId = pending?.id;
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setTimeout(() => expire(pendingId), 600000);
    return () => window.clearTimeout(timer);
  }, [pendingId]);

  function start(site: Site) {
    if (journey.current || writing.current) return;
    setNotice({siteId:"", text:"", conversion:false});
    setJourney({siteId:site.id, id:crypto.randomUUID(), stage:"portal"});
  }

  const extension = <a className="text-action" href="/bridge/intro-form-bridge.zip" download>{t("Chrome 연결 확장 다운로드", "Download the Chrome extension")}</a>;
  function card(site: Site) {
    const matches = targets.filter(target => siteOf(target).id === site.id);
    const selected = matches.length === 1 ? matches[0] : matches.find(target => target.connection === choices[site.id]);
    const waiting = pending?.siteId === site.id ? pending : null;
    const localName = site.local && site.local !== site.name && site.local !== site.en ? site.local : "";
    return <article className="job-site-card" key={site.id} aria-labelledby={"site-"+site.id}>
      <div className="job-site-heading"><div><h3 id={"site-"+site.id}>{t(site.name,site.en)}</h3>
        {site.domain && <span>{localName && <><span lang="ja">{localName}</span> · </>}{site.domain}</span>}</div>
        {site.url && <a className="text-action" href={site.url} target="_blank" rel="noopener noreferrer"
          aria-label={t(site.name+" 공고 보기", "Browse "+site.en+" jobs")}>{t("공고 보기", "Browse jobs")}<ArrowUpRight size={15} aria-hidden="true"/></a>}
      </div>
      {matches.length > 1 ? <div className="job-target">
        <label id={site.id+"-target-label"} htmlFor={site.id+"-target"}>{t("작성할 지원서", "Application to fill")}</label>
        <Dropdown id={site.id+"-target"} value={selected?.connection ?? ""} disabled={Boolean(busy || pending)}
          options={[{value:"",label:t("공고를 선택하세요", "Choose a posting")}, ...matches.map(target => ({
            value:target.connection, label:target.title+" · "+target.host+target.path,
          }))]} onChange={value=>setChoices(prev=>({...prev,[site.id]:value}))}/>
      </div> : selected ? <div className="job-target"><span>{t("연결한 지원서", "Connected application")}</span>
        <strong>{selected.title || selected.host}</strong><small>{selected.host}{selected.path}</small></div> :
        <p className="job-description">{t(site.description,site.descriptionEn)}</p>}
      {waiting && <div className="job-waiting"><p role="status">{waiting.stage === "portal" ?
        t("PC Chrome에 연결 확장 0.11.0을 설치한 뒤, 이 Intro 탭에서 확장 아이콘을 누르세요.", "Install extension 0.11.0 in desktop Chrome, then click its icon on this Intro tab.") :
        t("지원서 화면에서 확장 아이콘을 누른 뒤 Intro로 돌아오세요. 공고를 확인하고 자동 작성에 동의할 수 있어요.", "Click the extension on the application form, then return to Intro to confirm the posting and allow autofill.")}</p>
        {waiting.stage === "portal" && extension}
        <button type="button" className="text-action" onClick={()=>setJourney(null)}>{t("대기 취소", "Cancel request")}</button>
      </div>}
      {notice.siteId === site.id && notice.text && <p role="status" className="job-result">{notice.text}</p>}
      {notice.siteId === site.id && notice.conversion && <ConversionMessage problem={localized.conversions[notice.conversion].problem} target={notice.conversion}/>}
      <button type="button" className="action-solid job-write" aria-label={t(site.name+" 지원서 작성", "Write "+site.en+" application")}
        disabled={!hasResume || Boolean(pending || busy) || (matches.length > 1 && !selected)} onClick={()=>ask(site, selected)}>
        <Pencil size={16} aria-hidden="true"/>{busy === site.id ? (localized.conversions.ja.busy || localized.conversions.en.busy ? t("변환 중…","Translating…") : t("작성 중…","Filling…")) :
          waiting ? t("연결 대기 중","Waiting for connection") : t("작성","Write")}
      </button>
    </article>;
  }
  const suggested = consent?.target ? languageOf(consent.target) : "ko";
  const translatedTarget = suggested === "ko" ? null : suggested;
  return <div className="job-view" hidden={hidden}>
    {status === "ready" && !hasResume && <p className="source-strip"><span>{t("지원서에 사용할 이력서를 먼저 작성하세요.", "Write a résumé to use in your applications.")}</span>
      <Link className="text-action" href="/dashboard">{t("내 이력서 작성", "Write my résumé")}</Link></p>}
    {groups.map(group => <section key={group.id} className="job-group" aria-labelledby={"group-"+group.id}>
      <div className="job-group-heading"><h2 id={"group-"+group.id}>{group.title}</h2>
        {group.id === "jp" && <p>{t("일본 공고는 보통 일본어로 지원해요. 작성할 때 일본어로 변환해 쓸지 고를 수 있어요.",
          "Japanese postings usually expect Japanese. When you write, you can choose to translate your résumé first.")}{" "}
          <span className="job-group-status">{versionStatus.ja.current
            ? t("일본어판 " + versionStatus.ja.current + "개 항목", "Japanese version: " + versionStatus.ja.current + " fields") +
              (versionStatus.ja.stale ? t(" · 원문이 바뀐 항목 " + versionStatus.ja.stale + "개", " · " + versionStatus.ja.stale + " outdated") : "")
            : t("일본어판이 아직 없어요.", "No Japanese version yet.")}</span>{" "}
          <Link className="text-action" href="/dashboard?view=ja">{t("일본어판 보기", "Open the Japanese version")}</Link></p>}
        {group.id === "global" && <p>{t("영어 공고는 영문판으로 작성해요. 회사 채용 페이지 안에 들어간 Greenhouse·Lever 양식과, 단계가 나뉜 Workday·LinkedIn 양식은 지금 보이는 단계만 채워요.",
          "English postings are filled from your English version. Greenhouse and Lever forms embedded in company pages work too; multi-step Workday and LinkedIn forms are filled one step at a time.")}{" "}
          <span className="job-group-status">{versionStatus.en.current
            ? t("영문판 " + versionStatus.en.current + "개 항목", "English version: " + versionStatus.en.current + " fields") +
              (versionStatus.en.stale ? t(" · 원문이 바뀐 항목 " + versionStatus.en.stale + "개", " · " + versionStatus.en.stale + " outdated") : "")
            : t("영문판이 아직 없어요.", "No English version yet.")}</span>{" "}
          <Link className="text-action" href="/dashboard?view=en">{t("영문판 보기", "Open the English version")}</Link></p>}
      </div>
      <div className="job-site-grid">{group.cards.map(card)}</div>
    </section>)}
    {consent && (consent.target ? <AutofillConsent destination={destinationLabel(consent.target)} showResultTab
      language={translatedTarget ? {target:translatedTarget, value:language, onChange:setLanguage,
        pending:aiPending(record, localized.versions[translatedTarget], translatedTarget), ready:versionStatus[translatedTarget].current,
        byTitle:translatedTarget === "en" && findSite(consent.target)?.language !== "en" && englishTitle(consent.target.title)} : undefined}
      resume={variants.length ? {value:resumeChoice, onChange:setResumeChoice,
        options:[{value:"", label:""}, ...variants.map(variant => ({value:variant.id, label:[variant.company, variant.role].filter(Boolean).join(" · ")}))]} : undefined}
      onDismiss={()=>setConsent(null)} onConfirm={()=>write(consent.site.id, consent.target!, translatedTarget ? language : "ko", resumeChoice)}/> :
      <ConfirmationDialog title={t("채용 사이트를 열까요?", "Open the job site?")}
        description={t(consent.site.name+"("+consent.site.domain+")의 공고 목록을 새 탭으로 엽니다. 지원서를 연결하면 이력서를 입력하기 전에 해당 공고를 다시 확인합니다.",
          "Open "+consent.site.en+" ("+consent.site.domain+") in a new tab. After connecting an application, you’ll confirm the exact posting before any résumé details are filled.")}
        confirmLabel={t("동의하고 사이트 열기", "Allow and open site")}
        onConfirm={()=>start(consent.site)} onDismiss={()=>setConsent(null)}/>)}
    <details className="connection-guide job-guide"><summary className="disclosure-trigger">{t("처음 연결하는 방법", "How to connect a site")}<ChevronDown size={16} aria-hidden="true" className="dropdown-chevron"/></summary>
      <ol><li>{extension}{t(" 후 압축을 풀고 Chrome 확장 프로그램의 개발자 모드에서 폴더를 로드하세요.", ". Unzip it and load the folder in Chrome Extensions with Developer mode on.")}</li>
        <li>{t("이 탭에서 확장 아이콘을 누르고 원하는 사이트의 작성을 선택하세요. 공고의 지원서 작성 화면에서 확장 아이콘을 한 번 더 누르세요.", "Click the extension on this tab, then choose Write. Click the extension again on the application form.")}</li>
        <li>{t("입력 결과를 채용 사이트에서 확인하고 직접 제출하세요. 별도로 열어 둔 지원서도 확장으로 연결해 이 목록에서 선택할 수 있어요.", "Review and submit on the hiring site. You can also connect application tabs you opened separately and select them here.")}</li></ol>
    </details>
  </div>;
}
