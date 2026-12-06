// 실행: npm test  (이 파일은 ./doc-sync.ts만 가져온다)
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createDocStore, SyncFailure, type FailureKind, type LocalStorageLike, type ServerDoc, type SessionInfo,
} from "./doc-sync.ts";

type Doc = { name: string; items: string[] };
const key = "test.doc.v1";
const parse = (raw: string | null): Doc => (raw ? { name: "", items: [], ...JSON.parse(raw) } : { name: "", items: [] });
const serialize = (doc: Doc): string | null => (doc.name || doc.items.length ? JSON.stringify(doc) : null);
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const noop = () => {};

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const listeners = new Map<string, Set<() => void>>();
  let failWrites = false;
  const storage: LocalStorageLike & { data: Map<string, string>; failWrites(on: boolean): void; emit(k: string): void } = {
    data,
    failWrites(on) {
      failWrites = on;
    },
    read: k => data.get(k) ?? null,
    write(k, raw) {
      if (failWrites) return false;
      if (raw === null) data.delete(k);
      else data.set(k, raw);
      return true;
    },
    subscribe(k, listener) {
      const set = listeners.get(k) ?? new Set<() => void>();
      listeners.set(k, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    emit(k) {
      for (const listener of listeners.get(k) ?? []) listener();
    },
  };
  return storage;
}

function fakeSession(initial: SessionInfo = { status: "loading" }) {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: SessionInfo) {
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

type Call = { op: "load" | "save"; owner: string; version?: number; data?: unknown };
function fakeTransport(initial: ServerDoc) {
  const server: ServerDoc = { ...initial };
  const calls: Call[] = [];
  let nextFailure: FailureKind | null = null;
  let loadFails = false;
  return {
    server,
    calls,
    fail(kind: FailureKind) {
      nextFailure = kind;
    },
    failLoads(on: boolean) {
      loadFails = on;
    },
    async load(owner: string): Promise<ServerDoc> {
      calls.push({ op: "load", owner });
      if (loadFails) throw new SyncFailure("offline");
      return { ...server };
    },
    async save(owner: string, version: number, data: unknown): Promise<ServerDoc> {
      calls.push({ op: "save", owner, version, data });
      if (nextFailure) {
        const kind = nextFailure;
        nextFailure = null;
        throw new SyncFailure(kind);
      }
      if (version !== server.version) throw new SyncFailure("conflict");
      server.version += 1;
      server.data = data;
      return { ...server };
    },
  };
}

function manualScheduler() {
  let tasks: Array<{ run: () => void; cancelled: boolean; ms: number }> = [];
  return {
    schedule(run: () => void, ms: number) {
      const task = { run, cancelled: false, ms };
      tasks.push(task);
      return () => {
        task.cancelled = true;
      };
    },
    pendingMs: () => tasks.filter(task => !task.cancelled).map(task => task.ms),
    fireAll() {
      const due = tasks.filter(task => !task.cancelled);
      tasks = [];
      for (const task of due) task.run();
    },
  };
}

function setup(serverDoc: ServerDoc = { version: 0, data: null }, local: Record<string, string> = {}) {
  const storage = fakeStorage(local);
  const session = fakeSession();
  const transport = fakeTransport(serverDoc);
  const sched = manualScheduler();
  const store = createDocStore<Doc>({
    parse, serialize, localKey: key, transport, storage, session, schedule: sched.schedule, retryDelays: [2000],
  });
  store.subscribe(noop);
  return { store, storage, session, transport, sched };
}

test("세션이 loading이면 편집을 받지 않고 저장소도 건드리지 않는다", () => {
  const { store, storage, transport } = setup();
  store.change({ name: "김지원", items: [] });
  assert.equal(store.getSnapshot().status, "loading");
  assert.equal(storage.data.has(key), false);
  assert.deepEqual(transport.calls, []);
});

test("로컬 모드: 바로 쓰고, 쓰기에 실패하면 memory로 표시하고, 외부 변경을 다시 읽는다", async () => {
  const { store, storage, session } = setup();
  session.set({ status: "local" });
  store.change({ name: "김지원", items: [] });
  assert.equal(JSON.parse(storage.data.get(key)!).name, "김지원");
  assert.equal(store.getSnapshot().sync, "saved");

  storage.failWrites(true);
  store.change({ name: "메모리", items: [] });
  assert.equal(store.getSnapshot().sync, "memory");
  assert.equal(store.hasUnsavedChanges(), true);

  storage.failWrites(false);
  storage.data.set(key, JSON.stringify({ name: "외부", items: [] }));
  storage.emit(key);
  await settle();
  assert.equal(store.getSnapshot().value.name, "외부");
  assert.equal(store.getSnapshot().sync, "saved");
});

test("로그인: 계정 문서를 불러오고, flush는 기준 버전과 소유자를 담아 PUT하며 localStorage는 건드리지 않는다", async () => {
  const { store, storage, session, transport } = setup({ version: 3, data: { name: "김지원", items: [] } });
  session.set({ status: "user", id: "u-1" });
  await settle();
  assert.equal(store.getSnapshot().status, "ready");
  assert.equal(store.getSnapshot().version, 3);

  store.change({ name: "김지원2", items: [] });
  assert.equal(store.getSnapshot().sync, "pending");
  assert.equal(await store.flush(), true);
  const save = transport.calls.at(-1)!;
  assert.deepEqual([save.op, save.owner, save.version], ["save", "u-1", 3]);
  assert.equal(transport.server.version, 4);
  assert.equal(store.getSnapshot().version, 4);
  assert.equal(storage.data.has(key), false);
});

test("불러오기 실패: error 상태에서는 change가 무시되고 PUT도 없고, retry 뒤에 ready가 된다", async () => {
  const { store, session, transport } = setup({ version: 1, data: { name: "서버", items: [] } });
  transport.failLoads(true);
  session.set({ status: "user", id: "u-1" });
  await settle();
  assert.equal(store.getSnapshot().status, "error");
  store.change({ name: "무시", items: [] });
  assert.equal(await store.flush(), true);
  assert.equal(transport.calls.filter(call => call.op === "save").length, 0);

  transport.failLoads(false);
  store.retry();
  await settle();
  assert.equal(store.getSnapshot().status, "ready");
  assert.equal(store.getSnapshot().value.name, "서버");
});

test("409: 충돌 값을 받아 보여 주고 flush는 false, '이 화면 내용'은 서버 버전으로 다시 저장된다", async () => {
  const { store, session, transport } = setup({ version: 1, data: { name: "A", items: [] } });
  session.set({ status: "user", id: "u-1" });
  await settle();
  store.change({ name: "B", items: [] });
  transport.server.version = 2;
  transport.server.data = { name: "C", items: [] };
  assert.equal(await store.flush(), false);
  await settle();
  assert.equal(store.getSnapshot().sync, "conflict");
  assert.deepEqual(store.getSnapshot().conflict, { version: 2, value: { name: "C", items: [] } });

  await store.resolveConflict("mine");
  assert.equal(store.getSnapshot().sync, "saved");
  assert.equal(transport.server.data && (transport.server.data as Doc).name, "B");
  assert.equal(transport.server.version, 3);
});

test("409: '계정의 최신 내용'을 고르면 서버 값을 채택하고 저장하지 않는다", async () => {
  const { store, session, transport } = setup({ version: 1, data: { name: "A", items: [] } });
  session.set({ status: "user", id: "u-1" });
  await settle();
  store.change({ name: "B", items: [] });
  transport.server.version = 2;
  transport.server.data = { name: "C", items: [] };
  await store.flush();
  await settle();
  const before = transport.calls.length;
  await store.resolveConflict("theirs");
  assert.equal(store.getSnapshot().value.name, "C");
  assert.equal(store.getSnapshot().version, 2);
  assert.equal(store.hasUnsavedChanges(), false);
  assert.equal(transport.calls.length, before);
});

test("오프라인: 변경을 유지하고 재시도를 예약하며, retry로 저장된다", async () => {
  const { store, session, transport, sched } = setup({ version: 0, data: null });
  session.set({ status: "user", id: "u-1" });
  await settle();
  transport.fail("offline");
  store.change({ name: "대기", items: [] });
  assert.equal(await store.flush(), false);
  assert.equal(store.getSnapshot().sync, "offline");
  assert.deepEqual(sched.pendingMs(), [2000]);

  store.retry();
  await settle();
  assert.equal(store.getSnapshot().sync, "saved");
  assert.equal(store.hasUnsavedChanges(), false);
});

test("로그인 만료: signed-out으로 표시하고, 같은 사용자가 다시 로그인하면 저장을 이어서 한다", async () => {
  const { store, session, transport } = setup({ version: 0, data: null });
  session.set({ status: "user", id: "u-1" });
  await settle();
  transport.fail("auth");
  store.change({ name: "만료", items: [] });
  await store.flush();
  assert.equal(store.getSnapshot().sync, "signed-out");

  session.set({ status: "user", id: "u-1" });
  await settle();
  assert.equal(store.getSnapshot().sync, "saved");
  assert.equal(transport.server.data && (transport.server.data as Doc).name, "만료");
});

test("로컬 사본: 자동으로 올리지 않고, importLocal 성공 시 버전 0으로 올린 뒤 로컬 키를 지운다", async () => {
  const local = JSON.stringify({ name: "로컬", items: ["경험"] });
  const { store, session, transport, storage } = setup({ version: 0, data: null }, { [key]: local });
  session.set({ status: "user", id: "u-1" });
  await settle();
  assert.equal(transport.calls.filter(call => call.op === "save").length, 0);
  assert.equal(store.getSnapshot().localCopy?.name, "로컬");

  assert.equal(await store.importLocal(), true);
  const save = transport.calls.at(-1)!;
  assert.equal(save.version, 0);
  assert.equal(storage.data.has(key), false);
  assert.equal(store.getSnapshot().localCopy, null);
  assert.equal(store.getSnapshot().value.name, "로컬");
});

test("로컬 사본: 올리기가 실패하면 로컬 키를 그대로 둔다", async () => {
  const local = JSON.stringify({ name: "로컬", items: [] });
  const { store, session, transport, storage } = setup({ version: 0, data: null }, { [key]: local });
  session.set({ status: "user", id: "u-1" });
  await settle();
  transport.fail("offline");
  assert.equal(await store.importLocal(), false);
  assert.equal(storage.data.get(key), local);
  assert.equal(store.getSnapshot().localCopy?.name, "로컬");
});

test("로그아웃: 서버 값은 버리고 이 브라우저의 값으로 바뀐다", async () => {
  const { store, session } = setup({ version: 2, data: { name: "서버", items: [] } }, { [key]: JSON.stringify({ name: "로컬", items: [] }) });
  session.set({ status: "user", id: "u-1" });
  await settle();
  assert.equal(store.getSnapshot().value.name, "서버");
  session.set({ status: "local" });
  assert.equal(store.getSnapshot().source, "local");
  assert.equal(store.getSnapshot().value.name, "로컬");
});

test("discardLocal은 로컬 사본을 지운다", async () => {
  const { store, session, storage } = setup({ version: 0, data: null }, { [key]: JSON.stringify({ name: "로컬", items: [] }) });
  session.set({ status: "user", id: "u-1" });
  await settle();
  store.discardLocal();
  assert.equal(storage.data.has(key), false);
  assert.equal(store.getSnapshot().localCopy, null);
});
