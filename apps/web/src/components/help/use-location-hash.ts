"use client";

import { useSyncExternalStore } from "react";

// 해시는 useSyncExternalStore로만 읽는다. useState 초기값이나 effect 안의 setState로 읽으면
// 하이드레이션이 어긋나고 React Compiler 규칙에도 걸린다.
function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function read() {
  return window.location.hash;
}

export function useLocationHash() {
  return useSyncExternalStore(subscribe, read, () => "");
}
