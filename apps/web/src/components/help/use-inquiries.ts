"use client";

import { useEffect, useState } from "react";

import { listInquiries, type Inquiry } from "@/lib/inquiries";

type Loaded = { key: string; status: "ready" | "error"; items: Inquiry[] } | null;

// 로그인한 계정의 문의 목록. 응답은 effect 안의 콜백에서만 상태에 넣는다.
export function useMyInquiries(userId: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(null);
  const key = userId ? `${userId}:${attempt}` : null;

  useEffect(() => {
    if (!userId) return;
    const requestKey = `${userId}:${attempt}`;
    let alive = true;
    listInquiries().then(
      (items) => {
        if (alive) setLoaded({ key: requestKey, status: "ready", items });
      },
      () => {
        if (alive) setLoaded({ key: requestKey, status: "error", items: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [userId, attempt]);

  const current = loaded && key !== null && loaded.key === key ? loaded : null;
  const status: "idle" | "loading" | "ready" | "error" = !userId
    ? "idle"
    : current
      ? current.status
      : "loading";

  function retry() {
    setAttempt((value) => value + 1);
  }

  function add(item: Inquiry) {
    if (current?.status === "ready") setLoaded({ ...current, items: [item, ...current.items] });
    else retry();
  }

  function remove(id: string) {
    if (current) setLoaded({ ...current, items: current.items.filter((item) => item.id !== id) });
  }

  return { status, items: current?.items ?? [], retry, add, remove };
}
