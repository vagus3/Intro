"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { connect, fillEmptyFields, type ConnectedTarget, type SessionCheck } from "@/lib/application-form";
import { hasEntry, type ResumeRecord } from "@/lib/experiences";
import { summarize } from "@/lib/translated";
import { matchVariant, tailoredRecord, type ResumeVariant } from "@/lib/resume-variants";
import { useVariantsSnapshot } from "@/lib/vault-store";
import { englishTitle, languageOf, siteOf, type Language } from "@/lib/job-sites";
import { notifyCompleted, useCopy } from "./display-preferences";
import { Dropdown } from "./dropdown";
import { AutofillConsent, destinationLabel } from "./autofill-consent";
import { ConfirmationDialog } from "./confirmation-dialog";
import { aiPending, ConversionMessage, targetNames, useLocalizedResume } from "./translation-conversion";

export function useApplicationTargets(enabled = true) {
  const [targets, setTargets] = useState<ConnectedTarget[]>([]);
  const [accounts, setAccounts] = useState<SessionCheck[]>([]);
  const [choice, setChoice] = useState("");
  const [paired, setPaired] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const attempt = ++sequence.current;
    try {
      const reply = await connect({op:"status"}, "", 3000);
      if (attempt !== sequence.current) return;
      const available = reply.targets || [];
      setPaired(Array.isArray(reply.targets));
      setTargets(available);
      // 0.10.0 이하 확장은 accounts를 보내지 않는다.
      setAccounts(Array.isArray(reply.accounts) ? reply.accounts : []);
      setChoice(old => available.some(target => target.connection === old) ? old : "");
    } catch {
      if (attempt === sequence.current) { setTargets([]); setAccounts([]); setChoice(""); setPaired(false); }
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const counter = sequence;
    // 첫 조회는 렌더 직후로 미룬다(effect 안에서 동기적으로 상태를 바꾸지 않도록)
    const first = window.setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    window.addEventListener("intro-forms-changed", refresh);
    return () => {
      window.clearTimeout(first);
      counter.current++;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("intro-forms-changed", refresh);
    };
  }, [enabled, refresh]);
  return {targets, accounts, choice: choice || (targets.length === 1 ? targets[0].connection : ""), setChoice, paired, refresh};
}

export function hasResumeContent(record: ResumeRecord) {
  return record.entries.some(hasEntry) || Object.values(record.profile).some(value => value.trim());
}

export async function fillConnectedApplication(record: ResumeRecord, target: ConnectedTarget, t: ReturnType<typeof useCopy>) {
  const result = await fillEmptyFields(request => connect(request, t("지원서 탭을 다시 연결해 주세요.", "Reconnect the application tab.")), record, target.connection);
  const message = result.total ? t(
    target.host + " · " + result.filled + "개 입력, 기존 답변 " + result.existing + "개 유지, 직접 확인 " + result.review + "개",
    target.host + " · " + result.filled + " filled, " + result.existing + " existing, " + result.review + " need review"
  ) : t("인식할 수 있는 입력칸이 없어요. 채용 사이트에서 지원서 작성 화면을 열고 다시 연결하세요.",
    "No supported fields found. Open the application form on the hiring site and reconnect it.");
  if (result.filled) notifyCompleted(message);
  return {message, total:result.total};
}

export function ConnectedApplication({record, sites, showReviewLink = false}: {
  record: ResumeRecord; sites: ReturnType<typeof useApplicationTargets>; showReviewLink?: boolean;
}) {
  const t = useCopy();
  const targetId = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState<{action:"fill" | "open";target:ConnectedTarget} | null>(null);
  const [language, setLanguage] = useState<Language>("ja");
  const localized = useLocalizedResume();
  const variantSnap = useVariantsSnapshot();
  const variants: ResumeVariant[] = variantSnap.status === "ready" ? variantSnap.value : [];
  const [resumeChoice, setResumeChoice] = useState("");
  const [conversionFailed, setConversionFailed] = useState(false);
  const hasResume = hasResumeContent(record);
  const selected = sites.targets.find(target => target.connection === sites.choice);
  // 일본·영어 공고면 확인 창에서 번역판으로 쓸지 고른다(기본은 그 언어). 실패 메시지는 마지막으로 쓴 언어 기준.
  const suggested = consent?.action === "fill" ? languageOf(consent.target) : "ko";
  const translatedTarget = suggested === "ko" ? null : suggested;
  const [lastTarget, setLastTarget] = useState<"ja" | "en">("ja");
  async function openSelected(target:ConnectedTarget) {
    try { await connect({op:"open", connection:target.connection}, t("지원서 탭을 다시 연결해 주세요.", "Reconnect the application tab.")); }
    catch (error) {
      setMessage(error instanceof Error ? error.message : t("연결을 확인하세요.", "Check the connection."));
      void sites.refresh();
    }
  }
  async function fill(target:ConnectedTarget, writingLanguage:Language, variantId = "") {
    if (!hasResume || busy) return;
    setBusy(true); setMessage(""); setConversionFailed(false);
    try {
      if (writingLanguage !== "ko") setLastTarget(writingLanguage);
      // 공고별 이력서는 한국어로 쓸 때만 덮는다(번역판은 기본 이력서 기준).
      const variant = writingLanguage === "ko" ? variants.find(item => item.id === variantId) : undefined;
      const prepared = await localized.prepare(variant ? tailoredRecord(record, variant) : record, writingLanguage);
      if (!prepared) {
        setConversionFailed(true);
        const [ko, en] = targetNames[writingLanguage === "ko" ? "ja" : writingLanguage];
        setMessage(t(ko + "로 변환하지 못해 작성하지 않았어요.", "Nothing was filled because the " + en + " translation failed."));
        return;
      }
      const result = await fillConnectedApplication(prepared.record, target, t);
      setMessage(result.message + (prepared.skipped ? t(" 변환하지 못한 " + prepared.skipped + "개 항목은 비워 뒀어요.", " Left " + prepared.skipped + " untranslated fields empty.") : ""));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("연결을 확인하세요.", "Check the connection."));
      void sites.refresh();
    } finally { setBusy(false); }
  }
  async function runApproved() {
    if (!consent) return;
    if (selected?.connection !== consent.target.connection) {
      setMessage(t("지원서 연결이 바뀌었어요. 공고를 다시 선택하세요.", "The connection changed. Select the application again."));
      return;
    }
    if (consent.action === "open") await openSelected(consent.target);
    else await fill(consent.target, translatedTarget ? language : "ko", resumeChoice);
  }
  return <section className="connected-application sheet" aria-label={t("채용 사이트 자동 작성", "Application autofill")}>
    <h2>{t("채용 사이트 자동 작성", "Application autofill")}</h2>
    <p>{t("로그인한 지원서의 빈칸을 이력서로 채웁니다. 입력한 내용은 해당 사이트에서 확인하고 제출하세요.",
      "Fill empty fields on a signed-in application using your résumé. Review and submit on the hiring site.")}</p>
    {sites.targets.length > 0 && <div className="application-target">
      <label id={targetId+"-label"} htmlFor={targetId}>{t("입력할 지원서", "Application to fill")}</label>
      <Dropdown id={targetId} value={sites.choice} disabled={busy} onChange={value => {sites.setChoice(value); setMessage("");}}
        options={[
          ...(sites.targets.length > 1 ? [{value:"", label:t("지원서를 선택하세요", "Choose an application")}] : []),
          ...sites.targets.map(target => ({value:target.connection, label:target.host+" · "+target.title+" ("+target.path+")"})),
        ]}/>
    </div>}
    {!hasResume && <p>{t("이력서를 먼저 작성하세요.", "Write your résumé first.")}</p>}
    {sites.targets.length === 0 && <p>{sites.paired ? t("Intro가 연결됐어요. 로그인한 지원서 탭에서 확장 아이콘을 누르세요.", "Intro is connected. Click the extension on a signed-in application tab.")
      : t("처음에는 아래 안내에 따라 Intro와 지원서 탭을 연결하세요.", "Connect Intro and your application tab using the steps below.")}</p>}
    <div className="application-actions">
      {showReviewLink && <Link href="/job-sites" className="text-action">{t("채용 사이트 모아보기", "Browse job sites")}</Link>}
      <button type="button" className="action-solid" disabled={busy || !selected || !hasResume} onClick={()=>{
        if (!selected) return;
        setLanguage(languageOf(selected));
        setResumeChoice(matchVariant(variants, selected.title));
        setConsent({action:"fill",target:selected});
      }}>
        {busy ? (localized.conversions.ja.busy || localized.conversions.en.busy ? t("변환 중…", "Translating…") : t("작성 중…", "Filling…")) : t("빈칸 자동 작성", "Autofill empty fields")}
      </button>
      {selected && <button type="button" className="text-action" onClick={()=>setConsent({action:"open",target:selected})} disabled={busy}>{t("지원서 탭 보기", "View application tab")}</button>}
      {showReviewLink && <Link href="/apply-assist" className="text-action">{t("문항별 검토·수정", "Review and edit fields")}</Link>}
    </div>
    <details className="connection-guide">
      <summary className="disclosure-trigger">{t("지원서 탭 연결 방법", "How to connect an application tab")}<ChevronDown size={16} aria-hidden="true" className="dropdown-chevron"/></summary>
      <ol>
        <li><a href="/bridge/intro-form-bridge.zip" download className="text-action">{t("Chrome 연결 확장 다운로드", "Download the Chrome extension")}</a>
          {t(" 후 압축을 풀고 Chrome 확장 프로그램의 개발자 모드에서 폴더를 로드하세요. 기존 사용자는 0.11.0으로 업데이트하세요.", ". Unzip it and load the folder in Chrome Extensions with Developer mode on. Existing users should update to 0.11.0.")}</li>
        <li>{t("이 Intro 탭에서 확장 아이콘을 누르세요.", "Click the extension icon on this Intro tab.")}</li>
        <li>{t("다른 탭에서 채용 사이트에 직접 로그인하고 지원서 작성 화면을 연 뒤 확장 아이콘을 누르세요. 공고를 더 연결할 때도 이 단계를 반복하세요.", "In another tab, sign in to the hiring site, open the application form and click the extension. Repeat for other postings.")}</li>
      </ol>
      <p>{t("페이지를 이동하거나 새로고침하면 해당 탭을 다시 연결하세요. 파일 첨부와 선택 상자·체크박스는 직접 입력하세요.", "Reconnect after navigation or reload. Upload files and complete drop-downs and checkboxes on the hiring site.")}</p>
    </details>
    <p role="status">{message}</p>
    {conversionFailed && <ConversionMessage problem={localized.conversions[lastTarget].problem} target={lastTarget}/>}
    {consent && (consent.action === "fill" ? <AutofillConsent destination={destinationLabel(consent.target)}
      language={translatedTarget ? {target:translatedTarget, value:language, onChange:setLanguage,
        pending:aiPending(record, localized.versions[translatedTarget], translatedTarget),
        ready:summarize(record, localized.versions[translatedTarget], translatedTarget).current,
        byTitle:translatedTarget === "en" && siteOf(consent.target)?.language !== "en" && englishTitle(consent.target.title)} : undefined}
      resume={variants.length ? {value:resumeChoice, onChange:setResumeChoice,
        options:[{value:"", label:""}, ...variants.map(variant => ({value:variant.id, label:[variant.company, variant.role].filter(Boolean).join(" · ")}))]} : undefined}
      onConfirm={runApproved} onDismiss={()=>setConsent(null)}/> :
      <ConfirmationDialog title={t("지원서 탭으로 이동할까요?", "Switch to the application tab?")}
        description={t("‘"+destinationLabel(consent.target)+"’ 탭을 화면 앞으로 가져옵니다.", "Bring the tab for “"+destinationLabel(consent.target)+"” to the front.")}
        confirmLabel={t("동의하고 이동", "Allow and switch")} onConfirm={runApproved} onDismiss={()=>setConsent(null)}/>)}
  </section>;
}
