"use client";
import { useEffect, useState } from "react";
import { Download, File, Link2, Paperclip, Plus, X } from "lucide-react";
import { maxLinks, validURL, type EntryLink } from "@/lib/experiences";
import { getFile, listFiles, removeFiles, saveFiles, type Attachment } from "@/lib/resume-files";
import { useCopy } from "./display-preferences";
import { ConfirmationDialog } from "./confirmation-dialog";

type Props={owner:string; links:EntryLink[]; changeLinks:(update:(links:EntryLink[])=>EntryLink[])=>void};
export function EntryEvidence({owner,links,changeLinks}:Props) {
  const t=useCopy();
  const [files,setFiles]=useState<Attachment[]>([]);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const [removal,setRemoval]=useState<{kind:"file"|"link";id:string;label:string} | null>(null);
  useEffect(()=>{
    let current=true;
    listFiles(owner).then(next=>{if(current) setFiles(next);}).catch(()=>{if(current) setError(true);});
    return ()=>{current=false;};
  },[owner,revision]);
  async function operate(action:()=>Promise<void>) {
    setBusy(true); setError(false);
    try { await action(); setRevision(n=>n+1); }
    catch {setError(true);}
    finally {setBusy(false);}
  }
  async function download(id:string) {
    const file=await getFile(id);
    if (!file) throw new Error("File unavailable");
    const url=URL.createObjectURL(file);
    const anchor=document.createElement("a");
    anchor.href=url; anchor.download=file.name; anchor.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const firstLink=owner+"-link";
  const visible=links.length ? links : [{id:firstLink,url:""}];
  async function removeEvidence() {
    if (!removal) return;
    if (removal.kind === "link") {
      changeLinks(rows=>rows.filter(row=>row.id!==removal.id));
      return;
    }
    await removeFiles(owner,removal.id);
    setFiles(previous=>previous.filter(file=>file.id!==removal.id));
    setRevision(previous=>previous+1);
  }
  return <div className="evidence-box">
    <div><h4><Link2 size={17}/>{t("관련 링크","Related links")}</h4>
      {visible.map((link,index)=><div key={link.id} className="evidence-link-row">
        <input type="url" inputMode="url" aria-label={t("관련 링크 ","Related link ")+(index+1)} value={link.url} placeholder="https://"
          onChange={e=>{const url=e.target.value; changeLinks(previous=>{
            const rows=previous.length ? previous : [{id:firstLink,url:""}];
            return rows.map(row=>row.id===link.id ? {...row,url} : row);
          });}}/>
        {validURL(link.url) && <a href={validURL(link.url)} target="_blank" rel="noopener noreferrer">{t("열기","Open")}</a>}
        {(links.length>1 || link.url) && <button type="button" aria-label={t("링크 삭제 ","Remove link ")+(index+1)}
          onClick={()=>setRemoval({kind:"link",id:link.id,label:link.url || t("관련 링크 ","Related link ")+(index+1)})}><X size={16}/></button>}
        {link.url && !validURL(link.url) && <small>{t("http 또는 https 주소를 입력하세요.","Enter an http or https address.")}</small>}
      </div>)}
      <button id={owner+"-add-link"} type="button" className="inline-add" disabled={links.length>=maxLinks} onClick={()=>changeLinks(rows=>[...(rows.length ? rows : [{id:firstLink,url:""}]),{id:crypto.randomUUID(),url:""}])}><Plus size={15}/>{t("링크 추가","Add link")}</button>
    </div>
    <div><h4><Paperclip size={17}/>{t("첨부 파일","Attachments")}</h4>
      <small>{t("첨부 파일은 이 브라우저에만 저장돼요.","Attachments are saved in this browser only.")}</small>
      <label className="file-picker"><span>{t("파일 선택","Choose files")}</span><span>{t("포트폴리오 · 발표 자료 · 이미지","Portfolio, slides or images")}</span>
        <input id={owner+"-add-file"} type="file" multiple disabled={busy} aria-label={t("경험 파일 첨부","Attach evidence files")} onChange={e=>{
          const selected=Array.from(e.target.files || []); e.target.value="";
          if (selected.length) void operate(()=>saveFiles(owner,selected));
        }}/></label>
      <ul>{files.map(file=><li key={file.id}><File size={16}/><span>{file.name}<small>{Math.max(1,Math.ceil(file.size/1024)).toLocaleString()} KB</small></span>
        <button type="button" disabled={busy} aria-label={file.name+" "+t("다운로드","Download")} onClick={()=>void operate(()=>download(file.id))}><Download size={17}/></button>
        <button type="button" disabled={busy} aria-label={file.name+" "+t("삭제","Remove")}
          onClick={()=>setRemoval({kind:"file",id:file.id,label:file.name})}><X size={17}/></button></li>)}</ul>
      {error && <p role="alert">{t("파일 저장소를 사용할 수 없어요. 브라우저의 여유 공간과 권한을 확인하세요.","File storage is unavailable. Check your browser permissions and free space.")}</p>}
    </div>
    {removal && <ConfirmationDialog destructive
      title={removal.kind==="file" ? t("첨부 파일을 삭제할까요?","Delete this attachment?") : t("관련 링크를 삭제할까요?","Remove this link?")}
      description={t("이 경험에서 ‘"+removal.label+"’ 항목을 삭제해요.","“"+removal.label+"” will be removed from this experience.")}
      confirmLabel={removal.kind==="file" ? t("파일 삭제","Delete file") : t("링크 삭제","Remove link")}
      fallbackFocusId={owner+"-add-"+removal.kind}
      onConfirm={removeEvidence} onDismiss={()=>setRemoval(null)}/>}
  </div>;
}
