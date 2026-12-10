"use client";
/**
 * 이 브라우저에 기억하는 켜짐/꺼짐 값(예: 보관함의 공고 사이드바 열림). 서버 렌더와 첫 화면은 기본값으로 그리고,
 * 저장된 값은 그 뒤에 읽는다(useSyncExternalStore). 저장할 수 없으면 이 화면에서만 기억한다.
 */
import { useCallback, useSyncExternalStore } from "react";

const listeners = new Map<string, Set<() => void>>();
const memory = new Map<string, boolean>();

function read(key: string, fallback: boolean): boolean {
  if (!memory.has(key)) {
    let value = fallback;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === "1") value = true;
      else if (raw === "0") value = false;
    } catch {
      value = fallback;
    }
    memory.set(key, value);
  }
  return memory.get(key)!;
}

export function useStoredFlag(key: string, fallback: boolean): [boolean, (next: boolean) => void] {
  const subscribe = useCallback((listener: () => void) => {
    const set = listeners.get(key) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(key, set);
    return () => { set.delete(listener); };
  }, [key]);
  const value = useSyncExternalStore(subscribe, () => read(key, fallback), () => fallback);
  const update = useCallback((next: boolean) => {
    memory.set(key, next);
    try {
      window.localStorage.setItem(key, next ? "1" : "0");
    } catch {
      // 저장할 수 없으면 이 화면에서만 기억한다
    }
    listeners.get(key)?.forEach(listener => listener());
  }, [key]);
  return [value, update];
}
