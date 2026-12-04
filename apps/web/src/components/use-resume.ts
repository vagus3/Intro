"use client";
import { useMemo, useSyncExternalStore } from "react";
import { storageKey, type ProfileKey } from "@/lib/resume";

import { readRecord, serializeRecord, type ResumeRecord } from "@/lib/experiences";

const change = "intro-resume-changed";
let volatile: string | null | undefined;
function read() {
  if (volatile !== undefined) return volatile;
  try { return localStorage.getItem(storageKey); } catch { return null; }
}
function listen(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) { volatile = undefined; notify(); }
  };
  window.addEventListener("storage", sync);
  window.addEventListener(change, notify);
  return () => { window.removeEventListener("storage", sync); window.removeEventListener(change, notify); };
}
export function useResumeRecord() {
  const raw = useSyncExternalStore(listen, read, () => null);
  return useMemo(() => readRecord(raw), [raw]);
}
export function changeResume(update: (record: ResumeRecord) => ResumeRecord) {
  const raw = serializeRecord(update(readRecord(read())));
  let saved = true;
  try {
    if (raw === null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, raw);
    volatile = undefined;
  } catch { volatile = raw; saved = false; }
  window.dispatchEvent(new Event(change));
  return saved;
}
export function updateResume(key: ProfileKey, value: string) {
  return changeResume(record=>({...record,profile:{...record.profile,[key]:value}}));
}
