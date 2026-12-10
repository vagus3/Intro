"use client";
/**
 * 문서 동기화 엔진을 브라우저에 연결한다: 저장소(localStorage), 세션(use-session), 서버 API.
 * 엔진 본체는 doc-sync.ts에 있다. D(은행 문서 등)도 이 파일의 createBrowserDocStore를 그대로 쓴다.
 */
import { useSyncExternalStore } from "react";

import { api, ApiError } from "./api";
import {
  createDocStore, SyncFailure, type DocCodec, type DocSnapshot, type DocStore, type FailureKind,
  type LocalStorageLike, type ServerDoc, type SessionInfo, type SessionSource, type Transport,
} from "./doc-sync";
import { getSessionState, subscribeSession, type SessionState } from "@/components/auth/use-session";

/** localStorage를 안전하게 감싼다. 쓸 수 없으면 write가 false를 돌려주고 엔진이 현재 탭에만 보관한다. */
export const browserStorage: LocalStorageLike = {
  read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key, raw) {
    try {
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
      return true;
    } catch {
      return false;
    }
  },
  subscribe(key, listener) {
    // 탈퇴할 때 clearLocalData가 intro-resume-changed를 보낸다.
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener();
    };
    const onChanged = () => listener();
    window.addEventListener("storage", onStorage);
    window.addEventListener("intro-resume-changed", onChanged);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("intro-resume-changed", onChanged);
    };
  },
};

function toSessionInfo(state: SessionState): SessionInfo {
  if (state.status === "authenticated") return { status: "user", id: state.user.id };
  if (state.status === "unavailable" || state.status === "anonymous") return { status: "local" };
  return { status: "loading" };
}

export const browserSession: SessionSource = {
  get: () => toSessionInfo(getSessionState()),
  subscribe: subscribeSession,
};

function failureOf(error: unknown): SyncFailure {
  if (error instanceof SyncFailure) return error;
  if (!(error instanceof ApiError)) return new SyncFailure("offline");
  const kind: FailureKind =
    error.status === 409 ? "conflict"
    : error.status === 401 || error.status === 403 ? "auth"
    : error.status === 400 || error.status === 404 || error.status === 413 || error.status === 422 ? "rejected"
    : "offline";
  return new SyncFailure(kind);
}

function toServerDoc(body: unknown): ServerDoc {
  const doc = body as { version?: number; data?: unknown };
  return { version: typeof doc.version === "number" ? doc.version : 0, data: doc.data ?? null };
}

/** 서버 문서 API: GET → {version, data}(없으면 version 0), PUT {version, data} → {version, data}. */
export function apiTransport(endpoint: string): Transport {
  return {
    async load(owner) {
      try {
        return toServerDoc(await api(endpoint, { headers: { "X-Intro-Owner": owner } }));
      } catch (error) {
        throw failureOf(error);
      }
    },
    async save(owner, version, data) {
      try {
        return toServerDoc(await api(endpoint, {
          method: "PUT",
          headers: { "X-Intro-Owner": owner },
          body: JSON.stringify({ version, data }),
        }));
      } catch (error) {
        throw failureOf(error);
      }
    },
  };
}

type Pageable = {
  flush(): Promise<boolean>;
  hasUnsavedChanges(): boolean;
  refresh(): Promise<void>;
  retry(): void;
};
const registry = new Set<Pageable>();
let pageHooked = false;

function hookPage() {
  if (pageHooked || typeof window === "undefined") return;
  pageHooked = true;
  window.addEventListener("beforeunload", event => {
    if (!hasUnsavedDocs()) return;
    event.preventDefault();
    event.returnValue = "";
  });
  document.addEventListener("visibilitychange", () => {
    for (const store of registry) {
      if (document.visibilityState === "hidden") void store.flush();
      else void store.refresh();
    }
  });
  window.addEventListener("online", () => {
    for (const store of registry) store.retry();
  });
}

export function createBrowserDocStore<T>(options: DocCodec<T> & { localKey: string; endpoint: string }): DocStore<T> {
  const store = createDocStore<T>({
    parse: options.parse,
    serialize: options.serialize,
    localKey: options.localKey,
    transport: apiTransport(options.endpoint),
    storage: browserStorage,
    session: browserSession,
  });
  registry.add(store);
  hookPage();
  return store;
}

/** 저장하지 않은 변경이 있으면 로그아웃·탈퇴 전에 확인하도록 돌려준다. */
export async function flushAllDocs(): Promise<boolean> {
  const results = await Promise.all([...registry].map(store => store.flush()));
  return results.every(Boolean);
}

export function hasUnsavedDocs(): boolean {
  return [...registry].some(store => store.hasUnsavedChanges());
}

export function useDocSnapshot<T>(store: DocStore<T>): DocSnapshot<T> {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}
