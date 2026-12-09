"use client";
/**
 * 이력서(한국어 원본)와 번역판(일본어판·영문판)의 저장소. 로그아웃 상태는 브라우저에, 로그인 상태는 계정의 암호화 문서에 둔다.
 * 화면은 여기의 훅과 함수만 쓴다. 저장 방식은 doc-store.ts와 doc-sync.ts가 맡는다.
 */
import { useDocSnapshot, createBrowserDocStore } from "./doc-store";
import { readRecord, serializeRecord, type ResumeRecord } from "./experiences";
import { parseVersion, serializeVersion, storageKeys, type Target, type TranslatedVersion } from "./translated";
import { storageKey, type Profile, type ProfileKey } from "./resume";

export const resumeStore = createBrowserDocStore<ResumeRecord>({
  localKey: storageKey,
  endpoint: "/vault/resume/source",
  parse: readRecord,
  serialize: serializeRecord,
});

function versionStore(target: Target) {
  return createBrowserDocStore<TranslatedVersion>({
    localKey: storageKeys[target],
    endpoint: "/vault/resume/" + target,
    parse: parseVersion,
    serialize: serializeVersion,
  });
}
export const translatedStores = {ja: versionStore("ja"), en: versionStore("en")} as const;
export const japaneseStore = translatedStores.ja;
export const englishStore = translatedStores.en;

export function useResumeSnapshot() {
  return useDocSnapshot(resumeStore);
}

export function useTranslatedSnapshot(target: Target) {
  return useDocSnapshot(translatedStores[target]);
}

/** 이력서 화면이 쓰는 값. save는 값 또는 바꾸는 함수를 받는다. */
export function useResumeRecord() {
  const snapshot = useResumeSnapshot();
  return { record: snapshot.value, source: snapshot.source, status: snapshot.status, sync: snapshot.sync, save: resumeStore.change };
}

export function useTranslatedVersion(target: Target) {
  const snapshot = useTranslatedSnapshot(target);
  return { version: snapshot.value, source: snapshot.source, status: snapshot.status, sync: snapshot.sync, save: translatedStores[target].change };
}

export function updateProfile(key: ProfileKey, value: string) {
  resumeStore.change(current => ({ ...current, profile: { ...current.profile, [key]: value } as Profile }));
}

/** 번역판을 바꾸고 저장한다. 저장소가 거부해도 호출한 쪽은 바뀐 값을 받는다. */
export function changeTranslated(target: Target, update: (version: TranslatedVersion) => TranslatedVersion): TranslatedVersion {
  const store = translatedStores[target];
  const next = update(store.getSnapshot().value);
  store.change(next);
  return next;
}
