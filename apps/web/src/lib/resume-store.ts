"use client";
/**
 * 이력서(한국어 원본)와 일본어판의 저장소. 로그아웃 상태는 브라우저에, 로그인 상태는 계정의 암호화 문서에 둔다.
 * 화면은 여기의 훅과 함수만 쓴다. 저장 방식은 doc-store.ts와 doc-sync.ts가 맡는다.
 */
import { useDocSnapshot, createBrowserDocStore } from "./doc-store";
import { readRecord, serializeRecord, type ResumeRecord } from "./experiences";
import { japaneseStorageKey, parseJapanese, serializeJapanese, type JapaneseVersion } from "./japanese";
import { storageKey, type Profile, type ProfileKey } from "./resume";

export const resumeStore = createBrowserDocStore<ResumeRecord>({
  localKey: storageKey,
  endpoint: "/vault/resume/source",
  parse: readRecord,
  serialize: serializeRecord,
});

export const japaneseStore = createBrowserDocStore<JapaneseVersion>({
  localKey: japaneseStorageKey,
  endpoint: "/vault/resume/ja",
  parse: parseJapanese,
  serialize: serializeJapanese,
});

export function useResumeSnapshot() {
  return useDocSnapshot(resumeStore);
}

export function useJapaneseSnapshot() {
  return useDocSnapshot(japaneseStore);
}

/** 이력서 화면이 쓰는 값. save는 값 또는 바꾸는 함수를 받는다. */
export function useResumeRecord() {
  const snapshot = useResumeSnapshot();
  return { record: snapshot.value, source: snapshot.source, status: snapshot.status, sync: snapshot.sync, save: resumeStore.change };
}

export function useJapaneseVersion() {
  const snapshot = useJapaneseSnapshot();
  return { version: snapshot.value, source: snapshot.source, status: snapshot.status, sync: snapshot.sync, save: japaneseStore.change };
}

export function updateProfile(key: ProfileKey, value: string) {
  resumeStore.change(current => ({ ...current, profile: { ...current.profile, [key]: value } as Profile }));
}

/** 일본어판을 바꾸고 저장한다. 저장소가 거부해도 호출한 쪽은 바뀐 값을 받는다. */
export function changeJapanese(update: (version: JapaneseVersion) => JapaneseVersion): JapaneseVersion {
  const next = update(japaneseStore.getSnapshot().value);
  japaneseStore.change(next);
  return next;
}
