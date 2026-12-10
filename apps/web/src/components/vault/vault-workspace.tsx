"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { useCopy } from "@/components/display-preferences";
import { PageHeader } from "@/components/ui";
import { useResumeRecord } from "@/lib/resume-store";
import { itemStore, useItemsSnapshot, useVariantsSnapshot, variantStore } from "@/lib/vault-store";
import { bankCards } from "@/lib/vault-items";
import type { DocSnapshot } from "@/lib/doc-sync";
import clsx from "clsx";

import { BankView, type BankLayout } from "./bank-view";
import { TimelineView } from "./timeline-view";
import { VariantsView } from "./variants-view";

const VIEWS = [
  { key: "bank", href: "/vault", ko: "보관함", en: "Library" },
  { key: "timeline", href: "/vault?view=timeline", ko: "활동 정리", en: "Timeline" },
  { key: "resumes", href: "/vault?view=resumes", ko: "공고별 이력서", en: "Résumés by posting" },
] as const;

export function VaultWorkspace() {
  const t = useCopy();
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view") === "timeline" || params.get("view") === "resumes" ? params.get("view") : "bank";
  const posting = params.get("posting") ?? "";
  const addKind = params.get("add") ?? "";
  const editId = params.get("edit") ?? "";
  const layout: BankLayout = params.get("layout") === "map" ? "map" : "board";
  const { record } = useResumeRecord();
  const itemSnap = useItemsSnapshot();
  const variantSnap = useVariantsSnapshot();
  const [importMessage, setImportMessage] = useState("");
  const [dismissed, setDismissed] = useState(false);

  const items = itemSnap.value;
  const cards = useMemo(() => bankCards(record, items), [record, items]);
  const editable = itemSnap.status === "ready" && variantSnap.status === "ready";
  const serverMode = itemSnap.source === "server";
  const hasLocalCopy = Boolean(itemSnap.localCopy?.length || variantSnap.localCopy?.length);

  function setQuery(next: Record<string, string | null>) {
    const query = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    const text = query.toString();
    router.replace(text ? `/vault?${text}` : "/vault", { scroll: false });
  }

  async function importLocal() {
    const results: boolean[] = [];
    if (itemSnap.localCopy?.length) results.push(await itemStore.importLocal());
    if (variantSnap.localCopy?.length) results.push(await variantStore.importLocal());
    setImportMessage(results.every(Boolean) ? t("계정에 저장했어요. 이 브라우저의 사본은 지웠어요.", "Saved to your account. The copy in this browser was removed.") : t("저장하지 못했어요. 이 브라우저의 내용은 그대로 있어요.", "Couldn't save. What's in this browser is unchanged."));
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t("경험 보관함", "Experience library")}
        description={t(
          "기술 스택·성격·활동을 모아 두고, 공고마다 골라서 추천을 받고 공고별 이력서를 만들어요.",
          "Collect your skills, strengths and activities, pick some for a posting to get advice, and keep a résumé per posting.",
        )}
      />

      <nav aria-label={t("보관함 보기", "Library views")} className="flex flex-wrap gap-2 border-b border-rule pb-3">
        {VIEWS.map(item => {
          const current = item.key === view;
          return (
            <Link
              key={item.key}
              href={item.href}
              scroll={false}
              aria-current={current ? "page" : undefined}
              className={clsx("h-9 rounded-full px-4 text-sm leading-9", current ? "bg-ink text-white" : "text-ink-soft hover:text-ink")}
            >
              {t(item.ko, item.en)}
            </Link>
          );
        })}
      </nav>

      <div role="status" className="flex flex-col gap-2 text-sm text-ink-soft">
        {sameState(itemSnap, variantSnap) ? (
          <SyncNotice snapshot={itemSnap} retry={() => { itemStore.retry(); variantStore.retry(); }} />
        ) : (
          <>
            <SyncNotice label={t("보관함 항목", "Library items")} snapshot={itemSnap} retry={() => itemStore.retry()} />
            <SyncNotice label={t("공고별 이력서", "Résumés")} snapshot={variantSnap} retry={() => variantStore.retry()} />
          </>
        )}
      </div>

      {serverMode && hasLocalCopy && !dismissed ? (
        <section aria-labelledby="import-heading" className="sheet flex flex-col gap-3 p-5 text-sm">
          <h2 id="import-heading" className="font-semibold">
            {t("이 브라우저에만 저장된 보관함이 있어요", "Some library data is saved only in this browser")}
          </h2>
          <p>
            {t(
              `이 브라우저에만 저장된 보관함 항목 ${itemSnap.localCopy?.length ?? 0}개와 공고별 이력서 ${variantSnap.localCopy?.length ?? 0}개가 있어요. 계정에 암호화해 저장할까요?`,
              `This browser has ${itemSnap.localCopy?.length ?? 0} library items and ${variantSnap.localCopy?.length ?? 0} résumés by posting. Save them encrypted to your account?`,
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={importLocal} className="h-9 rounded-full bg-ink px-4 text-white">
              {t("계정에 저장", "Save to account")}
            </button>
            <button type="button" onClick={() => setDismissed(true)} className="h-9 rounded-full border border-rule px-4">
              {t("나중에", "Not now")}
            </button>
          </div>
          {importMessage ? <p role="status">{importMessage}</p> : null}
        </section>
      ) : null}

      {view === "bank" ? (
        <BankView
          items={items}
          cards={cards}
          postingId={posting}
          addKind={addKind}
          editId={editId}
          editable={editable}
          name={record.profile.name ?? ""}
          layout={layout}
          onQuery={setQuery}
        />
      ) : null}
      {view === "timeline" ? <TimelineView cards={cards} /> : null}
      {view === "resumes" ? (
        <VariantsView cards={cards} record={record} postingId={posting} editable={editable} onQuery={setQuery} />
      ) : null}
    </div>
  );
}

function sameState(a: DocSnapshot<unknown>, b: DocSnapshot<unknown>) {
  return a.status === b.status && a.sync === b.sync && a.source === b.source;
}

function SyncNotice({ label, snapshot, retry }: { label?: string; snapshot: DocSnapshot<unknown>; retry: () => void }) {
  const t = useCopy();
  const text = noticeFor(snapshot.status, snapshot.sync, snapshot.source, t);
  if (!text) return null;
  const problem = snapshot.status === "error" || snapshot.sync === "offline" || snapshot.sync === "conflict";
  return (
    <p>
      {label ? <span className="font-medium text-ink">{label}: </span> : null}
      {text}
      {problem ? (
        <button type="button" onClick={retry} className="ml-2 underline underline-offset-4">
          {snapshot.sync === "conflict" ? t("새로 불러오기", "Reload") : t("다시 시도", "Try again")}
        </button>
      ) : null}
      {snapshot.sync === "signed-out" ? (
        <Link href="/auth/login?next=%2Fvault" className="ml-2 underline underline-offset-4">
          {t("로그인", "Sign in")}
        </Link>
      ) : null}
    </p>
  );
}

function noticeFor(status: DocSnapshot<unknown>["status"], sync: DocSnapshot<unknown>["sync"], source: DocSnapshot<unknown>["source"], t: (ko: string, en: string) => string): string {
  if (status === "loading") return t("불러오는 중…", "Loading…");
  if (status === "error") return t("계정 보관함을 불러오지 못했어요.", "Couldn't load your library.");
  if (sync === "saving" || sync === "pending") return t("저장 중…", "Saving…");
  if (sync === "memory") return t("브라우저 저장소를 쓸 수 없어 이 탭에만 보관 중이에요.", "Browser storage is unavailable, so this is kept in this tab only.");
  if (sync === "offline") return t("저장하지 못했어요. 연결이 돌아오면 다시 저장해요.", "Couldn't save. We'll retry when you're back online.");
  if (sync === "conflict") return t("다른 기기에서 바뀐 내용과 겹쳐 저장하지 못했어요.", "Couldn't save because this changed on another device.");
  if (sync === "signed-out") return t("로그인이 만료됐어요. 다시 로그인하세요.", "Your sign-in expired. Sign in again.");
  if (sync === "rejected") return t("저장할 수 없는 값이 있어요. 입력한 내용을 확인해 주세요.", "Some values can't be saved. Check what you entered.");
  if (source === "server") return t("계정에 암호화해 저장돼요.", "Saved encrypted to your account.");
  return t("이 브라우저에 저장돼요. 로그인하면 계정에 암호화해 저장해요.", "Saved in this browser. Sign in to save it encrypted to your account.");
}
