"use client";
import { useMemo, useSyncExternalStore } from "react";
import { japaneseStorageKey, parseJapanese, serializeJapanese, type JapaneseVersion } from "@/lib/japanese";

const change = "intro-japanese-changed";
let volatile: string | null | undefined;
function read() {
  if (volatile !== undefined) return volatile;
  try { return localStorage.getItem(japaneseStorageKey); } catch { return null; }
}
function listen(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === japaneseStorageKey || event.key === null) { volatile = undefined; notify(); }
  };
  // Withdrawal clears every intro.* key and announces it as a résumé change.
  const cleared = () => { volatile = undefined; notify(); };
  window.addEventListener("storage", sync);
  window.addEventListener(change, notify);
  window.addEventListener("intro-resume-changed", cleared);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(change, notify);
    window.removeEventListener("intro-resume-changed", cleared);
  };
}
export function useJapaneseVersion() {
  const raw = useSyncExternalStore(listen, read, () => null);
  return useMemo(() => parseJapanese(raw), [raw]);
}
/** 일본어판을 바꾸고 저장한다. 저장소를 쓸 수 없으면 현재 탭에만 보관하고 false를 돌려준다. */
export function changeJapanese(update: (version: JapaneseVersion) => JapaneseVersion) {
  const next = update(parseJapanese(read()));
  const raw = serializeJapanese(next);
  let saved = true;
  try {
    if (raw === null) localStorage.removeItem(japaneseStorageKey);
    else localStorage.setItem(japaneseStorageKey, raw);
    volatile = undefined;
  } catch { volatile = raw; saved = false; }
  window.dispatchEvent(new Event(change));
  return {version:next, saved};
}
