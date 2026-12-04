"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronDown, Pencil } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import catalog from "../../public/bridge/job-sites.json";
import { connect, type ConnectedTarget } from "@/lib/application-form";
import { fillConnectedApplication, hasResumeContent, useApplicationTargets } from "./connected-application";
import { useCopy } from "./display-preferences";
import { Dropdown } from "./dropdown";
import { useResumeRecord } from "./use-resume";
import { AutofillConsent, destinationLabel } from "./autofill-consent";
import { ConfirmationDialog } from "./confirmation-dialog";

type Site = typeof catalog[number];
type Journey = {siteId:string; id:string; stage:"portal" | "target"};
const other = {id:"other", name:"기타 지원서", en:"Other applications", domain:"", url:"", description:"", descriptionEn:""};

function siteOf(target: ConnectedTarget) {
  return catalog.find(site => site.id === target.siteId) ?? catalog.find(site =>
    target.host === site.domain || target.host.endsWith("." + site.domain)) ?? other;
}

export function JobSites() {
  const record = useResumeRecord();
  const t = useCopy();
  const {paired, targets, refresh} = useApplicationTargets();
  const [choices, setChoices] = useState<Record<string,string>>({});
  const [pending, setPending] = useState<Journey | null>(null);
  const journey = useRef<Journey | null>(null);
  const writing = useRef(false);
  const [busy, setBusy] = useState("");
  const [consent, setConsent] = useState<{site:Site;target?:ConnectedTarget} | null>(null);
  const [notice, setNotice] = useState({siteId:"", text:""});
  const hasResume = hasResumeContent(record);
  const cards = targets.some(target => siteOf(target) === other) ? [...catalog, other] : catalog;

  function setJourney(next: Journey | null) {
    journey.current = next;
    setPending(next);
  }

  async function write(siteId: string, target: ConnectedTarget) {
    if (writing.current) return;
    if (!targets.some(item => item.connection === target.connection)) {
      setNotice({siteId, text:t("지원서 연결이 바뀌었어요. 작성할 공고를 다시 선택하세요.", "The connection changed. Select the posting again.")});
      return;
    }
    if (!hasResume) {
      setNotice({siteId, text:t("내 자기소개서에 원본을 먼저 작성하세요.", "Write your résumé first.")});
      return;
    }
    writing.current = true;
    setBusy(siteId);
    setNotice({siteId, text:""});
    try {
      const result = await fillConnectedApplication(record, target, t);
      let text = result.message;
      if (result.total) {
        try { await connect({op:"open", connection:target.connection}, t("지원서 탭을 직접 확인하세요.", "Check the application tab.")); }
        catch { text += t(" 지원서 탭을 직접 확인하세요.", " Check the application tab."); }
      }
      setNotice({siteId, text});
    } catch (error) {
      setNotice({siteId, text:error instanceof Error ? error.message : t("지원서를 다시 연결하세요.", "Reconnect the application.")});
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
        if (connected.length === 1) setConsent({site:siteOf(connected[0]), target:connected[0]});
        else setNotice({siteId:current.siteId, text:t("작성할 공고를 선택하세요.", "Select the posting you want to fill.")});
        return;
      }
      setJourney({...current, stage:"target"});
      try {
        await connect({op:"launch", siteId:current.siteId, launchId:current.id},
          t("채용 사이트를 열지 못했어요. 연결 확장을 다시 확인하세요.", "Could not open the job site. Reconnect the extension."));
      } catch (error) {
        if (journey.current?.id !== current.id) return;
        setJourney(null);
        setNotice({siteId:current.siteId, text:error instanceof Error ? error.message : t("채용 사이트를 다시 여세요.", "Reopen the job site.")});
      }
      return;
    }
    const target = targets.find(item => item.launchId === current.id && item.siteId === current.siteId);
    if (target) {
      setJourney(null);
      setConsent({site:siteOf(target), target});
    }
  });
  useEffect(() => { void advance(); }, [paired, targets, pending]);

  const expire = useEffectEvent((id: string) => {
    if (journey.current?.id !== id) return;
    setNotice({siteId:journey.current.siteId, text:t("연결 대기가 끝났어요. 작성 버튼을 눌러 다시 시작하세요.", "Connection timed out. Select Write to try again.")});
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
    setNotice({siteId:"", text:""});
    setJourney({siteId:site.id, id:crypto.randomUUID(), stage:"portal"});
  }

  const extension = <a className="text-action" href="/bridge/intro-form-bridge.zip" download>{t("Chrome 연결 확장 다운로드", "Download the Chrome extension")}</a>;
  return <div className="workspace-page job-directory" lang={t("ko","en")}>
    <header className="work-heading"><div><h1>{t("채용 사이트", "Job sites")}</h1>
      <p>{t("지원할 사이트를 고르세요. 작성 버튼을 누르면 저장한 이력서로 해당 지원서의 빈칸을 채웁니다.",
        "Choose a job site. Select Write to fill the application’s empty fields with your saved résumé.")}</p></div></header>
    {!hasResume && <p className="source-strip"><span>{t("지원서에 사용할 자기소개서를 먼저 작성하세요.", "Write a résumé to use in your applications.")}</span>
      <Link className="text-action" href="/dashboard">{t("내 자기소개서 작성", "Write my résumé")}</Link></p>}
    <div className="job-site-grid">{cards.map(site => {
      const matches = targets.filter(target => siteOf(target).id === site.id);
      const selected = matches.length === 1 ? matches[0] : matches.find(target => target.connection === choices[site.id]);
      const waiting = pending?.siteId === site.id ? pending : null;
      return <article className="job-site-card" key={site.id} aria-labelledby={"site-"+site.id}>
        <div className="job-site-heading"><div><h2 id={"site-"+site.id}>{t(site.name,site.en)}</h2>
          {site.domain && <span>{site.domain}</span>}</div>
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
          t("PC Chrome에 연결 확장 0.6.0을 설치한 뒤, 이 Intro 탭에서 확장 아이콘을 누르세요.", "Install extension 0.6.0 in desktop Chrome, then click its icon on this Intro tab.") :
          t("지원서 화면에서 확장 아이콘을 누른 뒤 Intro로 돌아오세요. 공고를 확인하고 자동 작성에 동의할 수 있어요.", "Click the extension on the application form, then return to Intro to confirm the posting and allow autofill.")}</p>
          {waiting.stage === "portal" && extension}
          <button type="button" className="text-action" onClick={()=>setJourney(null)}>{t("대기 취소", "Cancel request")}</button>
        </div>}
        {notice.siteId === site.id && notice.text && <p role="status" className="job-result">{notice.text}</p>}
        <button type="button" className="action-solid job-write" aria-label={t(site.name+" 지원서 작성", "Write "+site.en+" application")}
          disabled={!hasResume || Boolean(pending || busy) || (matches.length > 1 && !selected)} onClick={()=>setConsent({site, target:selected})}>
          <Pencil size={16} aria-hidden="true"/>{busy === site.id ? t("작성 중…","Filling…") : waiting ? t("연결 대기 중","Waiting for connection") : t("작성","Write")}
        </button>
      </article>;
    })}</div>
    {consent && (consent.target ? <AutofillConsent destination={destinationLabel(consent.target)} showResultTab
      onDismiss={()=>setConsent(null)} onConfirm={()=>write(consent.site.id, consent.target!)}/> :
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
