"use client";
import { Suspense, useEffect, useId, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BriefcaseBusiness, FileDown, FileText, FolderOpen, GraduationCap, Plus, Trash2, UserRound } from "lucide-react";
import { birthDateProblem, emailProblem, labels, koreanRegions, nameEnProblem, phoneProblem, postcodeProblem, profileLimits, type ProfileKey } from "@/lib/resume";
import { blankEntry, maxEntries, type Entry, type EntryKind, type EntryText } from "@/lib/experiences";
import { removeFiles } from "@/lib/resume-files";
import { resumeStore, updateProfile, useTranslatedSnapshot, useResumeSnapshot } from "@/lib/resume-store";
import { ResumeSyncNotice, SaveStatus } from "./resume-sync-notice";
import { ConnectedApplication, useApplicationTargets } from "./connected-application";
import { EntryEvidence } from "./entry-evidence";
import { useCopy } from "./display-preferences";
import { ConfirmationDialog } from "./confirmation-dialog";
import { LinkButton } from "./ui";
import { TranslatedResume } from "./translated-resume";
import { summarize, type Target } from "@/lib/translated";
import type { ResumeRecord } from "@/lib/experiences";

const sections=[
  {id:"contact",ko:"인적 사항",en:"Personal details",icon:UserRound},
  {id:"education",ko:"학력",en:"Education",icon:GraduationCap},
  {id:"career",ko:"경력",en:"Work experience",icon:BriefcaseBusiness},
  {id:"project",ko:"프로젝트·활동",en:"Projects & activities",icon:FolderOpen},
  {id:"introduction",ko:"자기소개서",en:"Personal statement",icon:FileText},
] as const;

type FieldProps = {
  label:string; value:string; onChange:(text:string)=>void; multiline?:boolean; placeholder?:string; type?:string;
  autoComplete?:string; inputMode?:"numeric"|"tel"|"email"|"url"|"text"; maxLength?:number; list?:string; lang?:string;
  min?:string; hint?:string; problem?:string|false; softMax?:number;
};

function Field({label,value,onChange,multiline=false,placeholder="",type="text",autoComplete,inputMode,maxLength,list,lang,min,hint,problem,softMax}:FieldProps) {
  const t=useCopy();
  const hintId=useId();
  // Long text is never cut silently: we show how far over the limit the text is instead.
  const count=Array.from(value).length;
  const over=softMax!==undefined && count>softMax;
  const invalid=Boolean(over || problem);
  const message=over ? t(softMax+"자까지 저장할 수 있어요. 지금 "+count+"자예요.","Up to "+softMax+" characters can be saved (now "+count+").") : problem || hint || "";
  const common={value, placeholder, autoComplete, lang, "aria-invalid":invalid || undefined, "aria-describedby":message ? hintId : undefined};
  return <label className="resume-field"><span>{label}</span>{multiline ?
    <textarea rows={3} {...common} onChange={e=>onChange(e.target.value)}/> :
    <input type={type} inputMode={inputMode} maxLength={maxLength} list={list} min={min} {...common} onChange={e=>onChange(e.target.value)}/>}
    {message && <small id={hintId} className="field-hint" data-invalid={invalid || undefined}>{message}</small>}</label>;
}

export function ResumeEditor() {
  const resume=useResumeSnapshot();
  const japaneseSnapshot=useTranslatedSnapshot("ja");
  const englishSnapshot=useTranslatedSnapshot("en");
  const sites=useApplicationTargets();
  const record=resume.value;
  const {profile,entries}=record;
  const t=useCopy();
  const [confirmId,setConfirmId]=useState("");
  const ready=resume.status==="ready" && japaneseSnapshot.status==="ready" && englishSnapshot.status==="ready";
  const loading=resume.status==="loading" || japaneseSnapshot.status==="loading" || englishSnapshot.status==="loading";
  // 편집 화면이 준비되면 주소(#entry-…)로 온 경우 그 항목으로 옮긴다. 상태를 바꾸지 않는다.
  useEffect(()=>{
    if (!ready) return;
    let target="";
    try { target=decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const element=target ? document.getElementById(target) : null;
    if (!element) return;
    element.scrollIntoView();
    if (element.tabIndex===-1) element.focus({preventScroll:true});
  },[ready]);
  const entryLimit:Record<EntryText,number> = {title:200, role:200, period:100, action:4000, result:4000};
  const problems:Partial<Record<ProfileKey,string|false>> = {
    nameEnGiven: nameEnProblem(profile.nameEnGiven) ? t("영문으로 입력하세요. 예: Jiwon","Use Latin letters, e.g. Jiwon") : false,
    nameEnFamily: nameEnProblem(profile.nameEnFamily) ? t("영문으로 입력하세요. 예: Kim","Use Latin letters, e.g. Kim") : false,
    birthDate: birthDateProblem(profile.birthDate) ? t("날짜를 확인하세요.","Check the date.") : false,
    phone: phoneProblem(profile.phone) ? t("전화번호 형식을 확인하세요. 예: 010-1234-5678","Check the number, e.g. 010-1234-5678") : false,
    email: emailProblem(profile.email) ? t("이메일 형식을 확인하세요.","Check the email address.") : false,
    postcode: postcodeProblem(profile.postcode) ? t("우편번호를 확인하세요. 예: 08826","Check the postal code, e.g. 08826") : false,
  };
  function editEntry(id:string, update:(entry:Entry)=>Entry) {
    resumeStore.change(current=>({...current,entries:current.entries.map(entry=>entry.id===id ? update(entry) : entry)}));
  }
  function add(kind:EntryKind) {
    if (entries.length>=maxEntries) return;
    const entry=blankEntry(kind,crypto.randomUUID());
    resumeStore.change(current=>({...current,entries:[...current.entries,entry]}));
    requestAnimationFrame(()=>document.getElementById("entry-"+entry.id)?.focus());
  }
  async function remove(id:string) {
    await removeFiles(id);
    resumeStore.change(current=>({...current,entries:current.entries.filter(entry=>entry.id!==id)}));
  }
  // One-line text inputs get maxLength; long text gets softMax so pasted text is never cut silently.
  function personal(key:ProfileKey, props:Partial<Omit<FieldProps,"label"|"value"|"onChange">>={}) {
    const multiline=Boolean(props.multiline);
    const limit=profileLimits[key];
    return <Field label={t(labels[key][0],labels[key][1])} value={profile[key]}
      onChange={value=>updateProfile(key,value)}
      {...props}
      maxLength={multiline || props.type==="date" ? undefined : limit}
      softMax={multiline ? limit : undefined}/>;
  }
  function entryCard(entry:Entry, position:number) {
    const career=entry.kind==="career";
    const name=career ? t("경력","Work experience") : t("프로젝트·활동","Project or activity");
    function input(key:EntryText,label:string,multiline=false,placeholder="") {
      return <Field label={label} value={entry[key]} multiline={multiline} placeholder={placeholder}
        maxLength={multiline ? undefined : entryLimit[key]} softMax={multiline ? entryLimit[key] : undefined}
        onChange={value=>editEntry(entry.id,original=>({...original,[key]:value}))}/>;
    }
    const title=entry.title || name+" "+(position+1);
    return <fieldset id={"entry-"+entry.id} tabIndex={-1} key={entry.id} className="exp-card">
      <legend className="sr-only">{name} {position+1}</legend>
      <div className="exp-top"><h3>{title}</h3>
        {!entry.id.endsWith("-main") && <button type="button" className="entry-delete" onClick={()=>setConfirmId(entry.id)} aria-label={name+" "+(position+1)+" "+t("삭제","Remove")}><Trash2 size={16}/></button>}
      </div>
      {confirmId===entry.id && <ConfirmationDialog destructive
        title={t("이 경험을 삭제할까요?","Delete this experience?")}
        description={t("‘"+title+"’에 작성한 내용과 함께 관련 링크와 첨부 파일도 삭제돼요.",
          "Deleting “"+title+"” will also remove its links and attachments.")}
        confirmLabel={t("경험 삭제","Delete experience")} fallbackFocusId={"add-"+entry.kind}
        failureMessage={t("첨부 파일 저장소에 접근하지 못했어요. 경험은 그대로 남아 있어요.","Could not access the files. Your experience has been kept.")}
        onConfirm={()=>remove(entry.id)} onDismiss={()=>setConfirmId("")}/>}
      <div className="entry-fields">
        {input("title",career ? t("회사·기관명","Employer") : t("프로젝트·활동명","Project or activity name"))}
        {input("role",career ? t("직무·직책","Job title") : t("맡은 역할","Your role"))}
        {input("period",t("활동 기간","Period"),false,t("예: 2025.03 – 2025.08","e.g. Mar 2025 – Aug 2025"))}
      </div>
      <div className="entry-narrative">
        {input("action",t("담당 업무","Responsibilities"),true,t("직접 맡아 진행한 일을 작성하세요.","Describe what you did."))}
        {input("result",t("주요 성과","Achievements"),true,t("그 결과로 달라진 점을 작성하세요.","Describe the outcome."))}
      </div>
      <EntryEvidence owner={entry.id} links={entry.links} changeLinks={update=>editEntry(entry.id,original=>({...original,links:update(original.links)}))}/>
    </fieldset>;
  }
  function section(id:typeof sections[number]["id"],content:ReactNode,action?:ReactNode) {
    const item=sections.find(item=>item.id===id)!;
    const Icon=item.icon;
    return <section id={id} className="editor-block" aria-labelledby={id+"-heading"}>
      <div className="block-heading"><div><Icon size={21} aria-hidden="true"/><h2 id={id+"-heading"}>{t(item.ko,item.en)}</h2></div>{action}</div>{content}
    </section>;
  }
  function experienceSection(kind:EntryKind) {
    const full=entries.length>=maxEntries;
    return section(kind,entries.filter(entry=>entry.kind===kind).map(entryCard),
      <button id={"add-"+kind} className="add-entry" type="button" disabled={full} onClick={()=>add(kind)}><Plus size={17}/>{kind==="career" ? t("경력 추가","Add experience") : t("프로젝트·활동 추가","Add project")}</button>);
  }
  const korean = <div className="studio-layout"><aside className="resume-index">
      <nav aria-label={t("이력서 작성 항목","Résumé sections")}><h2>{t("작성 항목","Sections")}</h2>
        {sections.map(({id,ko,en,icon:Icon})=><a key={id} href={"#"+id}><Icon size={17} aria-hidden="true"/>{t(ko,en)}</a>)}</nav>
      <SaveStatus snapshot={resume}/>
    </aside><div className="studio-sections">
      {section("contact",<div className="block-body">
        <p className="section-note">{t("지원서에 같은 칸이 있을 때만 자동으로 채워요. 모두 선택 항목이에요.","Filled in only when an application has a matching field. Every item is optional.")}</p>
        <div className="entry-fields">
          {personal("name",{autoComplete:"name"})}
          {personal("nameEnGiven",{lang:"en",autoComplete:"given-name",placeholder:"Jiwon",problem:problems.nameEnGiven})}
          {personal("nameEnFamily",{lang:"en",autoComplete:"family-name",placeholder:"Kim",problem:problems.nameEnFamily})}
          {personal("birthDate",{type:"date",min:"1900-01-01",autoComplete:"bday",problem:problems.birthDate})}
          {personal("phone",{type:"tel",inputMode:"tel",autoComplete:"tel",placeholder:"010-1234-5678",problem:problems.phone})}
          {personal("email",{type:"email",autoComplete:"email",problem:problems.email})}
          {personal("postcode",{inputMode:"numeric",autoComplete:"postal-code",placeholder:"08826",problem:problems.postcode})}
        </div>
        <fieldset className="address-group">
          <legend>{t("주소·거주지","Address and residence")}</legend>
          <p className="section-note">{t("‘거주지’ 칸에는 시·도와 시·군·구만, ‘주소’ 칸에는 상세 주소까지 넣어요.","Residence fields get the province and district only; address fields get the full address.")}</p>
          <div className="entry-fields">
            {personal("region",{list:"resume-regions",autoComplete:"address-level1",placeholder:t("예: 서울특별시","e.g. Seoul")})}
            {personal("city",{autoComplete:"address-level2",placeholder:t("예: 관악구","e.g. Gwanak-gu")})}
            {personal("addressDetail",{autoComplete:"street-address",placeholder:t("예: 관악로 1, 302동 101호","e.g. 1 Gwanak-ro, Unit 101")})}
          </div>
          <datalist id="resume-regions">{koreanRegions.map(region=><option key={region} value={region}/>)}</datalist>
        </fieldset>
      </div>)}
      {section("education",<div className="block-body entry-narrative">{personal("school")}{personal("major")}</div>)}
      {experienceSection("career")}{experienceSection("project")}
      {section("introduction",<div className="block-body">
        {personal("body",{multiline:true,placeholder:t("작성해 둔 자기소개서를 붙여 넣거나 여기서 시작하세요.","Paste your statement or start writing here.")})}
        <span className="editor-count">{Array.from(profile.body).length.toLocaleString()} {t("자","characters")}</span>
        {personal("motivation",{multiline:true,placeholder:t("어떤 일에 기여하고 싶은지 적어 보세요.","What work do you want to contribute to?")})}
      </div>)}
    </div></div>;
  const heading=<header className="work-heading"><div><h1>{t("내 이력서","My résumé")}</h1>
      <p>{t("인적 사항과 학력·경력, 자기소개서를 한곳에 정리하고 지원서마다 골라 쓰세요.","Keep your personal details, education, experience and statement in one place, then use them in each application.")}</p></div>
      <LinkButton href="/resume/print" className="shrink-0"><FileDown size={16} aria-hidden="true"/>{t("PDF로 저장","Save as PDF")}</LinkButton>
      </header>;
  if (loading) return <div lang={t("ko","en")} className="workspace-page resume-studio">{heading}
    <p role="status" className="resume-loading">{t("이력서를 불러오는 중…","Loading your résumé…")}</p></div>;
  if (!ready) return <div lang={t("ko","en")} className="workspace-page resume-studio">{heading}<ResumeSyncNotice/></div>;
  return <div lang={t("ko","en")} className="workspace-page resume-studio">
    {heading}
    <ResumeSyncNotice/>
    <ConnectedApplication record={record} sites={sites} showReviewLink/>
    {/* ?view=ja·en 은 브라우저에서만 읽는다. 미리 렌더링할 때는 한국어 원본 화면을 보여 준다. */}
    <Suspense fallback={<LanguageViews view="ko" korean={korean} record={record}/>}>
      <QueryViews korean={korean} record={record}/>
    </Suspense>
  </div>;
}

type View = "ko" | Target;
function QueryViews({korean, record}:{korean:ReactNode; record:ResumeRecord}) {
  const param = useSearchParams().get("view");
  const view: View = param === "ja" || param === "en" ? param : "ko";
  return <LanguageViews view={view} korean={korean} record={record}/>;
}

function LanguageViews({view, korean, record}:{view:View; korean:ReactNode; record:ResumeRecord}) {
  const t=useCopy();
  const router=useRouter();
  const pathname=usePathname();
  const versions={ja:useTranslatedSnapshot("ja").value, en:useTranslatedSnapshot("en").value};
  function badge(target:Target) {
    const status=summarize(record,versions[target],target);
    const attention=status.stale+status.missing;
    return status.current+status.stale>0 && attention>0 && <span className="switch-badge">{t("확인 "+attention,attention+" to check")}</span>;
  }
  function show(next:View) {
    if (next!==view) router.replace(next==="ko" ? pathname : pathname+"?view="+next,{scroll:false});
  }
  return <>
    <div className="language-switch" role="group" aria-label={t("이력서 언어","Résumé language")}>
      <button type="button" aria-pressed={view==="ko"} onClick={()=>show("ko")}>{t("한국어 원본","Korean original")}</button>
      <button type="button" aria-pressed={view==="ja"} onClick={()=>show("ja")}>{t("일본어 지원용","For Japanese applications")}{badge("ja")}</button>
      <button type="button" aria-pressed={view==="en"} onClick={()=>show("en")}>{t("영어 지원용","For English applications")}{badge("en")}</button>
    </div>
    {view==="ko" ? korean : <TranslatedResume key={view} record={record} target={view}/>}
  </>;
}
