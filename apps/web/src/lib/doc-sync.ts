/**
 * 문서 동기화 엔진. 로그아웃 상태는 브라우저 저장소에, 로그인 상태는 서버 문서에 저장한다.
 *
 * 이 파일은 다른 모듈을 가져오지 않는다(노드 테스트가 그대로 실행한다). 그래서 enum, namespace,
 * 생성자 매개변수 속성 같은 실행 문법을 쓰지 않는다. 브라우저 쪽 연결은 doc-store.ts에 있다.
 *
 * 규칙 요약
 * - 세션이 loading이면 아무것도 하지 않고 편집도 받지 않는다.
 * - 로그인 상태에서 불러오기에 실패하면 status가 error가 되고, 그동안 change·importLocal은 저장하지 않는다.
 * - 저장 실패는 종류별로 나눠 표시한다. 조용히 사라지는 변경은 없다.
 */

export type SessionInfo = { status: "loading" } | { status: "local" } | { status: "user"; id: string };
export type SessionSource = { get(): SessionInfo; subscribe(listener: () => void): () => void };
export type LocalStorageLike = {
  read(key: string): string | null;
  write(key: string, raw: string | null): boolean;
  subscribe(key: string, listener: () => void): () => void;
};
export type ServerDoc = { version: number; data: unknown };
export type FailureKind = "conflict" | "auth" | "offline" | "rejected";

export class SyncFailure extends Error {
  kind: FailureKind;
  constructor(kind: FailureKind) {
    super(kind);
    this.kind = kind;
  }
}

export type Transport = {
  load(owner: string): Promise<ServerDoc>;
  save(owner: string, version: number, data: unknown): Promise<ServerDoc>;
};
export type SyncState = "saved" | "memory" | "pending" | "saving" | "offline" | "conflict" | "signed-out" | "rejected";
export type DocSnapshot<T> = {
  value: T;
  source: "local" | "server";
  status: "loading" | "ready" | "error";
  sync: SyncState;
  version: number;
  conflict: { version: number; value: T } | null;
  localCopy: T | null;
};
export type DocCodec<T> = { parse(raw: string | null): T; serialize(value: T): string | null };
export type DocStoreOptions<T> = DocCodec<T> & {
  localKey: string;
  transport: Transport;
  storage: LocalStorageLike;
  session: SessionSource;
  debounceMs?: number;
  maxWaitMs?: number;
  retryDelays?: number[];
  schedule?: (run: () => void, ms: number) => () => void;
};
export type DocStore<T> = {
  subscribe(listener: () => void): () => void;
  getSnapshot(): DocSnapshot<T>;
  getServerSnapshot(): DocSnapshot<T>;
  change(next: T | ((current: T) => T)): void;
  flush(): Promise<boolean>;
  retry(): void;
  refresh(): Promise<void>;
  resolveConflict(keep: "mine" | "theirs"): Promise<void>;
  importLocal(): Promise<boolean>;
  discardLocal(): void;
  hasUnsavedChanges(): boolean;
};

const defaultRetryDelays = [2000, 5000, 15000, 30000, 60000];

function defaultSchedule(run: () => void, ms: number): () => void {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
}

export function createDocStore<T>(options: DocStoreOptions<T>): DocStore<T> {
  const { localKey, transport, storage, session } = options;
  const debounceMs = options.debounceMs ?? 1000;
  const maxWaitMs = options.maxWaitMs ?? 5000;
  const retryDelays = options.retryDelays ?? defaultRetryDelays;
  const schedule = options.schedule ?? defaultSchedule;

  const initial: DocSnapshot<T> = {
    value: options.parse(null),
    source: "local",
    status: "loading",
    sync: "saved",
    version: 0,
    conflict: null,
    localCopy: null,
  };
  let snapshot: DocSnapshot<T> = initial;
  const listeners = new Set<() => void>();
  const unsubscribes: Array<() => void> = [];
  let started = false;

  let mode: "loading" | "local" | "user" = "loading";
  let userId = "";
  let generation = 0;
  let volatile: string | null | undefined;
  let dirty = false;
  let inflight: Promise<void> | null = null;
  let cancelTimer: (() => void) | null = null;
  let firstChangeAt: number | null = null;
  let retryIndex = 0;

  function notify() {
    for (const listener of listeners) listener();
  }
  // 값이 실제로 바뀔 때만 새 객체로 바꾼다. 그래야 getSnapshot이 같은 참조를 돌려준다.
  function update(patch: Partial<DocSnapshot<T>>) {
    const keys = Object.keys(patch) as Array<keyof DocSnapshot<T>>;
    if (keys.every(key => Object.is(snapshot[key], patch[key]))) return;
    snapshot = { ...snapshot, ...patch };
    notify();
  }
  function cancelScheduled() {
    cancelTimer?.();
    cancelTimer = null;
  }
  // 저장소와 서버 값을 화면 값으로 바꾸는 변환(JSON 왕복).
  function toData(value: T): unknown {
    return JSON.parse(options.serialize(value) ?? "{}");
  }
  function fromData(data: unknown): T {
    return options.parse(data == null ? null : JSON.stringify(data));
  }
  function readLocal(): string | null {
    if (volatile !== undefined) return volatile;
    return storage.read(localKey);
  }
  function enterLocal() {
    generation++;
    cancelScheduled();
    dirty = false;
    firstChangeAt = null;
    retryIndex = 0;
    mode = "local";
    userId = "";
    const raw = readLocal();
    snapshot = {
      value: options.parse(raw),
      source: "local",
      status: "ready",
      sync: volatile !== undefined ? "memory" : "saved",
      version: 0,
      conflict: null,
      localCopy: null,
    };
    notify();
  }
  function enterUser(id: string) {
    generation++;
    cancelScheduled();
    dirty = false;
    firstChangeAt = null;
    retryIndex = 0;
    mode = "user";
    userId = id;
    update({ source: "server", status: "loading", value: options.parse(null), sync: "saved", version: 0, conflict: null, localCopy: null });
    void loadServer(generation);
  }
  function localCopyNow(): T | null {
    const raw = storage.read(localKey);
    return raw === null ? null : options.parse(raw);
  }
  async function loadServer(gen: number): Promise<void> {
    const owner = userId;
    try {
      const doc = await transport.load(owner);
      if (gen !== generation) return;
      dirty = false;
      update({
        value: fromData(doc.data),
        source: "server",
        status: "ready",
        sync: "saved",
        version: doc.version,
        conflict: null,
        localCopy: localCopyNow(),
      });
    } catch {
      if (gen !== generation) return;
      update({ status: "error" });
    }
  }
  async function loadConflict(gen: number): Promise<void> {
    const owner = userId;
    try {
      const doc = await transport.load(owner);
      if (gen !== generation) return;
      update({ conflict: { version: doc.version, value: fromData(doc.data) } });
    } catch {
      if (gen !== generation) return;
      update({ conflict: null });
    }
  }
  function applyFailure(kind: FailureKind, gen: number) {
    if (gen !== generation) return;
    if (kind === "conflict") {
      update({ sync: "conflict" });
      void loadConflict(gen);
    } else if (kind === "auth") {
      update({ sync: "signed-out" });
    } else if (kind === "rejected") {
      update({ sync: "rejected" });
    } else {
      update({ sync: "offline" });
      scheduleRetry();
    }
  }
  function scheduleRetry() {
    const delay = retryDelays[Math.min(retryIndex, retryDelays.length - 1)];
    retryIndex++;
    cancelScheduled();
    cancelTimer = schedule(() => {
      cancelTimer = null;
      void save();
    }, delay);
  }
  function scheduleSave() {
    cancelScheduled();
    const now = Date.now();
    if (firstChangeAt === null) firstChangeAt = now;
    const wait = Math.min(debounceMs, firstChangeAt + maxWaitMs - now);
    cancelTimer = schedule(() => {
      cancelTimer = null;
      firstChangeAt = null;
      void save();
    }, Math.max(0, wait));
  }
  function canSend(): boolean {
    return mode === "user" && snapshot.status === "ready" && dirty && snapshot.sync !== "conflict";
  }
  async function sendOnce(gen: number): Promise<void> {
    const sent = snapshot.value;
    const sentVersion = snapshot.version;
    const owner = userId;
    update({ sync: "saving" });
    try {
      const doc = await transport.save(owner, sentVersion, toData(sent));
      if (gen !== generation) return;
      retryIndex = 0;
      if (snapshot.value === sent) {
        dirty = false;
        update({ version: doc.version, sync: "saved" });
      } else {
        update({ version: doc.version, sync: "pending" });
        scheduleSave();
      }
    } catch (error) {
      const kind: FailureKind = error instanceof SyncFailure ? error.kind : "offline";
      applyFailure(kind, gen);
    }
  }
  async function save(): Promise<void> {
    while (inflight) await inflight;
    if (!canSend()) return;
    const current = sendOnce(generation);
    inflight = current;
    try {
      await current;
    } finally {
      if (inflight === current) inflight = null;
    }
  }
  function onSession() {
    const info = session.get();
    if (info.status === "loading") return;
    if (info.status === "local") {
      enterLocal();
      return;
    }
    if (mode === "user" && userId === info.id) {
      // 같은 사용자가 다시 로그인하면 막혔던 저장만 다시 시도한다.
      if (snapshot.sync === "signed-out") void save();
      return;
    }
    enterUser(info.id);
  }
  function onStorage() {
    if (mode === "local") {
      volatile = undefined;
      update({ value: options.parse(readLocal()), sync: "saved" });
    } else if (mode === "user") {
      update({ localCopy: localCopyNow() });
    }
  }

  // 메서드끼리 부를 때도 this에 기대지 않도록 같은 객체를 이름으로 참조한다(구조 분해해서 써도 동작).
  const store: DocStore<T> = {
    subscribe(listener) {
      listeners.add(listener);
      if (!started) {
        started = true;
        unsubscribes.push(session.subscribe(onSession));
        unsubscribes.push(storage.subscribe(localKey, onStorage));
        onSession();
      }
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    getServerSnapshot() {
      return initial;
    },
    change(next) {
      if (mode === "loading" || snapshot.status !== "ready") return;
      const value = typeof next === "function" ? (next as (current: T) => T)(snapshot.value) : next;
      if (mode === "local") {
        const raw = options.serialize(value);
        const saved = storage.write(localKey, raw);
        volatile = saved ? undefined : raw;
        update({ value, sync: saved ? "saved" : "memory" });
        return;
      }
      dirty = true;
      if (snapshot.sync === "conflict" || snapshot.sync === "signed-out") {
        update({ value });
        return;
      }
      update({ value, sync: "pending" });
      scheduleSave();
    },
    async flush() {
      if (mode !== "user") return true;
      if (dirty) {
        cancelScheduled();
        await save();
      }
      return !dirty;
    },
    retry() {
      if (mode !== "user") return;
      const gen = generation;
      if (snapshot.status === "error") {
        update({ status: "loading" });
        void loadServer(gen);
        return;
      }
      if (snapshot.sync === "conflict" && snapshot.conflict === null) {
        void loadConflict(gen);
        return;
      }
      cancelScheduled();
      if (dirty) void save();
    },
    async refresh() {
      if (mode !== "user") return;
      if (snapshot.sync === "offline") {
        store.retry();
        return;
      }
      if (snapshot.status !== "ready" || snapshot.sync !== "saved" || dirty || inflight) return;
      const gen = generation;
      const owner = userId;
      try {
        const doc = await transport.load(owner);
        if (gen !== generation || dirty) return;
        if (doc.version > snapshot.version) update({ value: fromData(doc.data), version: doc.version });
      } catch {
        // 새로고침 실패는 조용히 넘긴다. 다음 기회에 다시 본다.
      }
    },
    async resolveConflict(keep) {
      const conflict = snapshot.conflict;
      if (!conflict) return;
      if (keep === "theirs") {
        dirty = false;
        update({ value: conflict.value, version: conflict.version, conflict: null, sync: "saved" });
        return;
      }
      dirty = true;
      update({ version: conflict.version, conflict: null, sync: "pending" });
      await save();
    },
    async importLocal() {
      if (mode !== "user" || snapshot.status !== "ready" || snapshot.sync === "conflict") return false;
      if (!(await store.flush())) return false;
      const raw = storage.read(localKey);
      if (raw === null) return false;
      const local = options.parse(raw);
      const gen = generation;
      const owner = userId;
      try {
        const doc = await transport.save(owner, snapshot.version, toData(local));
        if (gen !== generation) return false;
        storage.write(localKey, null);
        dirty = false;
        update({ value: local, version: doc.version, localCopy: null, sync: "saved" });
        return true;
      } catch (error) {
        const kind: FailureKind = error instanceof SyncFailure ? error.kind : "offline";
        applyFailure(kind, gen);
        return false;
      }
    },
    discardLocal() {
      storage.write(localKey, null);
      update({ localCopy: null });
    },
    hasUnsavedChanges() {
      return mode === "local" ? volatile !== undefined : dirty;
    },
  };
  return store;
}
