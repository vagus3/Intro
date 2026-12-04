"use client";
import { Suspense, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BriefcaseBusiness, Check, FileText, FolderOpen, GraduationCap, Plus, Trash2, UserRound } from "lucide-react";
import { labels, type ProfileKey } from "@/lib/resume";
import { blankEntry, type Entry, type EntryKind, type EntryText } from "@/lib/experiences";
import { removeFiles } from "@/lib/resume-files";
import { changeResume, updateResume, useResumeRecord } from "./use-resume";
import { ConnectedApplication, useApplicationTargets } from "./connected-application";
import { EntryEvidence } from "./entry-evidence";
import { useCopy } from "./display-preferences";
import { ConfirmationDialog } from "./confirmation-dialog";
import { JapaneseResume } from "./japanese-resume";
import { useJapaneseVersion } from "./use-japanese";
import { summarize } from "@/lib/japanese";
import type { ResumeRecord } from "@/lib/experiences";

const sections=[
  {id:"introduction",ko:"자기소개",en:"Personal statement",icon:FileText},
  {id:"contact",ko:"기본 정보",en:"Contact",icon:UserRound},
  {id:"education",ko:"학력",en:"Education",icon:GraduationCap},
  {id:"career",ko:"경력",en:"Work experience",icon:BriefcaseBusiness},
  {id:"project",ko:"프로젝트·활동",en:"Projects & activities",icon:FolderOpen},
] as const;

function Field({label,value,onChange,multiline=false,placeholder="",type="text"}:{
  label:string;value:string;onChange:(text:string)=>void;multiline?:boolean;placeholder?:string;type?:string;
}) {
  return <label className="resume-field"><span>{label}</span>{multiline ?
    <textarea rows={3} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/> :
    <input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>}</label>;
}

export function ResumeEditor() {
  const record=useResumeRecord();
  const sites=useApplicationTargets();
  const {profile,entries}=record;
  const t=useCopy();
  const [persisted,setPersisted]=useState(true);
  const [confirmId,setConfirmId]=useState("");
  function editEntry(id:string, update:(entry:Entry)=>Entry) {
    setPersisted(changeResume(current=>({...current,entries:current.entries.map(entry=>entry.id===id ? update(entry) : entry)})));
  }
  function add(kind:EntryKind) {
    const entry=blankEntry(kind,crypto.randomUUID());
    setPersisted(changeResume(current=>({...current,entries:[...current.entries,entry]})));
    requestAnimationFrame(()=>document.getElementById("entry-"+entry.id)?.focus());
  }
  async function remove(id:string) {
    await removeFiles(id);
    setPersisted(changeResume(current=>({...current,entries:current.entries.filter(entry=>entry.id!==id)})));
  }
  function personal(key:ProfileKey, multiline=false, placeholder="",type="text") {
    return <Field label={t(labels[key][0],labels[key][1])} value={profile[key]} multiline={multiline} type={type} placeholder={placeholder}
      onChange={value=>setPersisted(updateResume(key,value))}/>;
  }
  function entryCard(entry:Entry, position:number) {
    const career=entry.kind==="career";
    const name=career ? t("경력","Work experience") : t("프로젝트·활동","Project or activity");
    function input(key:EntryText,label:string,multiline=false,placeholder="") {
      return <Field label={label} value={entry[key]} multiline={multiline} placeholder={placeholder}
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
    return section(kind,entries.filter(entry=>entry.kind===kind).map(entryCard),
      <button id={"add-"+kind} className="add-entry" type="button" onClick={()=>add(kind)}><Plus size={17}/>{kind==="career" ? t("경력 추가","Add experience") : t("프로젝트·활동 추가","Add project")}</button>);
  }
  const korean = <div className="studio-layout"><aside className="resume-index">
      <nav aria-label={t("이력서 작성 항목","Résumé sections")}><h2>{t("작성 항목","Sections")}</h2>
        {sections.map(({id,ko,en,icon:Icon})=><a key={id} href={"#"+id}><Icon size={17} aria-hidden="true"/>{t(ko,en)}</a>)}</nav>
      <span role="status" className="index-save"><Check size={15}/>{persisted ? t("브라우저에 자동 저장","Autosaves in this browser") : t("현재 탭에만 보관 중","Available in this tab only")}</span>
    </aside><div className="studio-sections">
      {section("introduction",<div className="block-body">
        {personal("body",true,t("작성해 둔 자기소개서를 붙여 넣거나 여기서 시작하세요.","Paste your statement or start writing here."))}
        <span className="editor-count">{Array.from(profile.body).length.toLocaleString()} {t("자","characters")}</span>
        {personal("motivation",true,t("어떤 일에 기여하고 싶은지 적어 보세요.","What work do you want to contribute to?"))}
      </div>)}
      {section("contact",<div className="block-body entry-fields">{personal("name")}{personal("email",false,"","email")}{personal("phone",false,"","tel")}</div>)}
      {section("education",<div className="block-body entry-narrative">{personal("school")}{personal("major")}</div>)}
      {experienceSection("career")}{experienceSection("project")}
    </div></div>;
  return <div lang={t("ko","en")} className="workspace-page resume-studio">
    <header className="work-heading"><div><h1>{t("내 자기소개서","My résumé")}</h1>
      <p>{t("자기소개와 경험을 기록하고, 지원할 때 필요한 내용을 골라 쓰세요.","Keep your statement and experience together, then choose what to use for each application.")}</p></div>
      </header>
    <ConnectedApplication record={record} sites={sites} showReviewLink/>
    {/* ?view=ja 는 브라우저에서만 읽는다. 미리 렌더링할 때는 한국어 원본 화면을 보여 준다. */}
    <Suspense fallback={<LanguageViews view="ko" korean={korean} record={record}/>}>
      <QueryViews korean={korean} record={record}/>
    </Suspense>
  </div>;
}

function QueryViews({korean, record}:{korean:ReactNode; record:ResumeRecord}) {
  const view = useSearchParams().get("view") === "ja" ? "ja" : "ko";
  return <LanguageViews view={view} korean={korean} record={record}/>;
}

function LanguageViews({view, korean, record}:{view:"ko" | "ja"; korean:ReactNode; record:ResumeRecord}) {
  const t=useCopy();
  const router=useRouter();
  const pathname=usePathname();
  const status=summarize(record,useJapaneseVersion());
  const attention=status.stale+status.missing;
  function show(next:"ko" | "ja") {
    if (next!==view) router.replace(next==="ja" ? pathname+"?view=ja" : pathname,{scroll:false});
  }
  return <>
    <div className="language-switch" role="group" aria-label={t("이력서 언어","Résumé language")}>
      <button type="button" aria-pressed={view==="ko"} onClick={()=>show("ko")}>{t("한국어 원본","Korean original")}</button>
      <button type="button" aria-pressed={view==="ja"} onClick={()=>show("ja")}>{t("일본어 지원용","For Japanese applications")}
        {status.current+status.stale>0 && attention>0 && <span className="switch-badge">{t("확인 "+attention,attention+" to check")}</span>}</button>
    </div>
    {view==="ja" ? <JapaneseResume record={record}/> : korean}
  </>;
}
