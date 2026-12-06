"use client";
/**
 * 경험 보관함 항목과 공고별 이력서의 저장소. 로그아웃 상태는 브라우저에, 로그인 상태는 계정의 암호화 문서에 둔다.
 * 저장 방식(버전, 충돌, 가져오기)은 doc-store.ts와 doc-sync.ts가 맡고, 여기서는 두 문서의 키와 읽기·쓰기만 정한다.
 */
import { createBrowserDocStore, useDocSnapshot } from "./doc-store";
import { readVariants, serializeVariants, type ResumeVariant } from "./resume-variants";
import { readItems, serializeItems, type VaultItem } from "./vault-items";

export const itemStore = createBrowserDocStore<VaultItem[]>({
  localKey: "intro.vault.items.v1",
  endpoint: "/vault/bank/items",
  parse: readItems,
  serialize: serializeItems,
});

export const variantStore = createBrowserDocStore<ResumeVariant[]>({
  localKey: "intro.resume.variants.v1",
  endpoint: "/vault/bank/variants",
  parse: readVariants,
  serialize: serializeVariants,
});

export function useItemsSnapshot() {
  return useDocSnapshot(itemStore);
}

export function useVariantsSnapshot() {
  return useDocSnapshot(variantStore);
}
