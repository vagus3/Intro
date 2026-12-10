import { empty, parseProfile, type Profile } from "./resume.ts";

export type EntryKind = "career" | "project";
export type EntryLink = {id:string; url:string};
export type EntryText = "title" | "role" | "period" | "action" | "result";
export type Entry = Record<EntryText,string> & {id:string; kind:EntryKind; links:EntryLink[]};
export type ResumeRecord = {profile:Profile; entries:Entry[]};
export const maxEntries = 100;
export const maxLinks = 20;
export function blankEntry(kind:EntryKind, id:string):Entry {
  return {id,kind,title:"",role:"",period:"",action:"",result:"",links:[]};
}
export function validURL(text:string) {
  try { const url = new URL(text); return ["https:","http:"].includes(url.protocol) ? url.href : ""; }
  catch { return ""; }
}
export function hasEntry(entry:Entry) {
  return Boolean(entry.title.trim() || entry.role.trim() || entry.period.trim() || entry.action.trim() || entry.result.trim() || entry.links.some(link=>link.url.trim()));
}
export function readRecord(raw:string|null):ResumeRecord {
  const profile=parseProfile(raw);
  const entries:Entry[]=[];
  try {
    const list=JSON.parse(raw || "{}")?.entries;
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!item || typeof item.id!=="string" || !["career","project"].includes(item.kind) || entries.some(entry=>entry.id===item.id)) continue;
        const entry=blankEntry(item.kind,item.id);
        for (const key of ["title","role","period","action","result"] as const) if(typeof item[key]==="string") entry[key]=item[key];
        // Keep only the known link fields so the stored shape stays {id,url}.
        if(Array.isArray(item.links)) entry.links=item.links
          .filter((link:EntryLink)=>link && typeof link.id==="string" && typeof link.url==="string")
          .map((link:EntryLink)=>({id:link.id,url:link.url}));
        entries.push(entry);
      }
    }
  } catch { /* The same fallback also handles old or unavailable storage. */ }
  if (!entries.some(entry=>entry.kind==="career")) {
    entries.unshift({...blankEntry("career","career-main"),title:profile.company,role:profile.role,action:profile.action,result:profile.result});
  }
  if (!entries.some(entry=>entry.kind==="project")) entries.push(blankEntry("project","project-main"));
  return {profile,entries};
}
export function applicationProfile(record:ResumeRecord, entry?:Entry):Profile {
  if (!entry) return record.profile;
  return {...record.profile,
    company:entry.kind==="career" ? entry.title : record.profile.company,
    project:entry.kind==="project" ? entry.title : "",
    role:entry.role, action:entry.action, result:entry.result, period:entry.period,
    portfolio:entry.links.map(link=>validURL(link.url)).find(Boolean) || "",
  };
}
export function serializeRecord(record:ResumeRecord):string|null {
  const career=record.entries.find(entry=>entry.kind==="career");
  const flat=career ? applicationProfile(record,career) : {...record.profile,company:"",role:"",action:"",result:""};
  const changedStructure=record.entries.length>2 || record.entries.some(entry=>entry.links.length>0 || !entry.id.endsWith("-main"));
  if (!Object.keys(empty).some(key=>flat[key as keyof Profile].trim()) && !record.entries.some(hasEntry) && !changedStructure) return null;
  return JSON.stringify({...flat,entries:record.entries});
}
