"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

type Preference = "largeWriting" | "reduceMotion" | "english" | "coolBackground" | "completionAlerts";
const prefix = "intro.display.";
const changeEvent = "intro-display-change";
const temporary = new Map<Preference, boolean>();

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changeEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changeEvent, notify);
  };
}

function read(preference: Preference) {
  const fallback = temporary.get(preference);
  if (fallback !== undefined) return fallback;
  try {
    return localStorage.getItem(prefix + preference) === "1";
  } catch {
    return false;
  }
}

export function useDisplayPreference(preference: Preference) {
  return useSyncExternalStore(subscribe, () => read(preference), () => false);
}

export function setDisplayPreference(preference: Preference, enabled: boolean) {
  let saved = true;
  try {
    if (enabled) localStorage.setItem(prefix + preference, "1");
    else localStorage.removeItem(prefix + preference);
    temporary.delete(preference);
  } catch {
    temporary.set(preference, enabled);
    saved = false;
  }
  window.dispatchEvent(new Event(changeEvent));
  return saved;
}

export function useCopy() {
  const english = useDisplayPreference("english");
  return (ko: string, en: string) => english ? en : ko;
}

export function notifyCompleted(message: string) {
  window.dispatchEvent(new CustomEvent("intro-operation-complete", {detail:message}));
}

export function DisplayPreferences({ children }: { children: ReactNode }) {
  const largeWriting = useDisplayPreference("largeWriting");
  const reduceMotion = useDisplayPreference("reduceMotion");
  const cool = useDisplayPreference("coolBackground");
  const alerts = useDisplayPreference("completionAlerts");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!alerts) return;
    let timer: number;
    const show = (event: Event) => {
      setMessage((event as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(""), 4500);
    };
    window.addEventListener("intro-operation-complete", show);
    return () => { window.clearTimeout(timer); window.removeEventListener("intro-operation-complete", show); setMessage(""); };
  }, [alerts]);
  return (
    <div className="app-surface" data-cool={cool || undefined} data-large-writing={largeWriting || undefined} data-reduce-motion={reduceMotion || undefined}>
      {children}
      {alerts && message && <div className="completion-toast" aria-hidden="true">{message}</div>}
    </div>
  );
}
