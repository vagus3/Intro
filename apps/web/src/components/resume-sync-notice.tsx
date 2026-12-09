"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, CloudOff, LoaderCircle, TriangleAlert } from "lucide-react";
import type { DocSnapshot } from "@/lib/doc-sync";
import { hasEntry, type ResumeRecord } from "@/lib/experiences";
import { englishStore, japaneseStore, resumeStore, useTranslatedSnapshot, useResumeSnapshot } from "@/lib/resume-store";
import { hasResumeContent } from "./connected-application";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";

/** 저장 상태 표시(span.index-save). 로그인 여부에 따라 문구가 다르다. */
export function SaveStatus({snapshot}: {snapshot: DocSnapshot<unknown>}) {
  const t = useCopy();
  const {source, sync} = snapshot;
  const view = source === "local" && sync !== "memory" ? {icon: Check, state: "ok", text: t("브라우저에 자동 저장", "Autosaves in this browser")}
    : source === "local" ? {icon: CloudOff, state: "warn", text: t("현재 탭에만 보관 중", "Available in this tab only")}
    : sync === "saved" ? {icon: Check, state: "ok", text: t("계정에 저장됨", "Saved to your account")}
    : sync === "pending" || sync === "saving" ? {icon: LoaderCircle, state: "busy", text: t("저장 중…", "Saving…")}
    : sync === "offline" ? {icon: CloudOff, state: "warn", text: t("저장 대기 중", "Waiting to save")}
    : sync === "conflict" ? {icon: TriangleAlert, state: "warn", text: t("저장 멈춤 · 충돌", "Paused · conflict")}
    : sync === "signed-out" ? {icon: TriangleAlert, state: "warn", text: t("저장 멈춤 · 다시 로그인 필요", "Paused · sign in again")}
    : {icon: TriangleAlert, state: "warn", text: t("저장하지 못함", "Not saved")};
  const Icon = view.icon;
  return <span role="status" className="index-save" data-state={view.state}><Icon size={15} aria-hidden="true"/>{view.text}</span>;
}

type Confirm = "mine" | "theirs" | "replace" | "discard" | "";

/**
 * 저장 문제와 로그인 전 사본을 알린다. 처음 해당하는 알림 하나만 보여 준다.
 * 되돌릴 수 없는 선택은 확인 창을 거친다. 로그아웃 상태(local)에서는 아무것도 그리지 않는다.
 */
export function ResumeSyncNotice() {
  const t = useCopy();
  const resume = useResumeSnapshot();
  const ja = useTranslatedSnapshot("ja");
  const en = useTranslatedSnapshot("en");
  const [confirm, setConfirm] = useState<Confirm>("");
  const [uploading, setUploading] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  if (resume.source === "local") return null;

  const record: ResumeRecord = resume.value;
  const conflicted = resume.sync === "conflict" ? resumeStore : ja.sync === "conflict" ? japaneseStore : en.sync === "conflict" ? englishStore : null;
  const conflictSnapshot = resume.sync === "conflict" ? resume : ja.sync === "conflict" ? ja : en;
  const failed = resume.status === "error" || ja.status === "error" || en.status === "error";
  const hasLocalCopy = resume.localCopy !== null || ja.localCopy !== null || en.localCopy !== null;
  const retryAll = () => {
    resumeStore.retry();
    japaneseStore.retry();
    englishStore.retry();
  };

  async function upload() {
    setUploading(true);
    setUploadFailed(false);
    let ok = true;
    if (resume.localCopy !== null) ok = (await resumeStore.importLocal()) && ok;
    if (ja.localCopy !== null) ok = (await japaneseStore.importLocal()) && ok;
    if (en.localCopy !== null) ok = (await englishStore.importLocal()) && ok;
    setUploading(false);
    setUploadFailed(!ok);
  }
  function discardAll() {
    if (resume.localCopy !== null) resumeStore.discardLocal();
    if (ja.localCopy !== null) japaneseStore.discardLocal();
    if (en.localCopy !== null) englishStore.discardLocal();
  }

  if (failed) return <section className="sync-notice" data-tone="warn" role="alert">
    <p>{t("계정에 저장된 이력서를 불러오지 못했어요. 빈 이력서로 덮어쓰지 않도록 편집을 잠시 막았어요.",
      "We couldn't load the résumé saved to your account. Editing is paused so nothing gets overwritten.")}</p>
    <div className="sync-actions"><button type="button" className="action-solid" onClick={retryAll}>{t("다시 시도", "Try again")}</button></div>
  </section>;

  if (conflicted) {
    const latest = conflictSnapshot.conflict;
    return <>
      <section className="sync-notice" data-tone="warn" role="alert">
        <p><strong>{t("다른 기기나 탭에서 이력서가 먼저 바뀌었어요", "Your résumé changed on another device or tab")}</strong></p>
        <p>{t("이 화면에서 고친 내용은 아직 저장하지 않았어요. 어느 쪽을 남길지 고르세요.",
          "Your edits on this screen haven't been saved yet. Choose which version to keep.")}</p>
        <div className="sync-actions">
          {latest ? <>
            <button type="button" className="action-solid" onClick={() => setConfirm("mine")}>{t("이 화면 내용으로 저장", "Keep this screen's version")}</button>
            <button type="button" className="text-action" onClick={() => setConfirm("theirs")}>{t("계정의 최신 내용 불러오기", "Load the latest version")}</button>
          </> : <button type="button" className="action-solid" onClick={() => conflicted.retry()}>{t("다시 시도", "Try again")}</button>}
        </div>
      </section>
      {confirm === "mine" && <ConfirmationDialog destructive
        title={t("이 화면 내용으로 저장할까요?", "Keep this screen's version?")}
        description={t("다른 기기나 탭에서 바꾼 내용은 사라지고 지금 화면의 이력서가 계정에 저장돼요.",
          "Changes made on other devices or tabs will be lost, and the résumé on this screen will be saved to your account.")}
        confirmLabel={t("이 화면 내용으로 저장", "Keep this screen's version")}
        onConfirm={() => conflicted.resolveConflict("mine")} onDismiss={() => setConfirm("")}/>}
      {confirm === "theirs" && <ConfirmationDialog destructive
        title={t("계정의 최신 내용을 불러올까요?", "Load the latest version from your account?")}
        description={t("이 화면에서 저장하지 않은 변경은 사라져요.", "Unsaved changes on this screen will be lost.")}
        confirmLabel={t("최신 내용 불러오기", "Load the latest version")}
        onConfirm={() => conflicted.resolveConflict("theirs")} onDismiss={() => setConfirm("")}/>}
    </>;
  }

  if ([resume, ja, en].some(item => item.sync === "signed-out")) return <section className="sync-notice" data-tone="warn" role="alert">
    <p>{t("로그인이 만료돼 이력서를 저장하지 못했어요. 다시 로그인하면 이어서 저장해요. 그 전에 이 탭을 닫으면 저장하지 않은 변경은 사라져요.",
      "Your sign-in expired, so your résumé wasn't saved. Sign in again to keep saving. Closing this tab first discards unsaved edits.")}</p>
    <div className="sync-actions"><Link className="action-solid" href="/auth/login?next=%2Fdashboard">{t("다시 로그인", "Sign in again")}</Link></div>
  </section>;

  if ([resume, ja, en].some(item => item.sync === "offline")) return <section className="sync-notice" role="status">
    <p>{t("연결이 끊겨 아직 저장하지 못했어요. 연결되면 자동으로 다시 저장해요.", "You're offline, so changes aren't saved yet. We'll retry automatically.")}</p>
    <div className="sync-actions"><button type="button" className="action-solid" onClick={retryAll}>{t("지금 다시 저장", "Save now")}</button></div>
  </section>;

  if ([resume, ja, en].some(item => item.sync === "rejected")) return <section className="sync-notice" data-tone="warn" role="alert">
    <p>{t("서버가 이력서를 저장하지 않았어요. 아주 긴 항목이 있는지 확인하세요(자기소개서 본문 20,000자, 그 밖의 글 칸 4,000자까지).",
      "The server didn't accept your résumé. Check for very long fields (statement up to 20,000 characters, other text fields up to 4,000).")}</p>
    <div className="sync-actions"><button type="button" className="action-solid" onClick={retryAll}>{t("다시 저장", "Save again")}</button></div>
  </section>;

  if (!hasLocalCopy) return null;

  const copy = resume.localCopy;
  const copyName = copy?.profile.name.trim() ?? "";
  const experiences = copy ? copy.entries.filter(hasEntry).length : 0;
  const withJapanese = ja.localCopy !== null;
  const withEnglish = en.localCopy !== null;
  const summary = t(
    "이 브라우저 사본: " + (copyName || "이름 없음") + " · 경험 " + experiences + "개" + (withJapanese ? " · 일본어판 포함" : "") + (withEnglish ? " · 영문판 포함" : ""),
    "This browser's copy: " + (copyName || "No name") + " · " + experiences + " experiences" + (withJapanese ? " · Japanese version included" : "") + (withEnglish ? " · English version included" : ""));
  const accountHasResume = hasResumeContent(record);
  return <section className="sync-notice" aria-labelledby="local-copy-heading">
    <h2 id="local-copy-heading">{t("로그인 전에 이 브라우저에 쓴 이력서가 있어요", "This browser has a résumé from before you signed in")}</h2>
    <p>{summary}</p>
    {accountHasResume ? <>
      <p>{t("계정에도 이력서가 있어요. 이 브라우저 사본으로 계정의 이력서를 바꾸거나, 사본을 지울 수 있어요. 고르기 전까지는 계정의 이력서를 보여 줘요.",
        "Your account already has a résumé. You can replace it with this browser's copy or delete the copy. Until you choose, we show the account's résumé.")}</p>
      <div className="sync-actions">
        <button type="button" className="action-solid" disabled={uploading} onClick={() => setConfirm("replace")}>{t("이 브라우저 사본으로 바꾸기", "Replace with this copy")}</button>
        <button type="button" className="text-action" disabled={uploading} onClick={() => setConfirm("discard")}>{t("브라우저 사본 지우기", "Delete browser copy")}</button>
      </div>
    </> : <>
      <p>{t("계정에 올리면 다른 기기에서도 이어서 쓸 수 있어요. 올리면 이 브라우저의 사본은 지워요.",
        "Upload it to your account to keep using it on other devices. The copy in this browser is removed after upload.")}</p>
      <div className="sync-actions">
        <button type="button" className="action-solid" disabled={uploading} onClick={() => void upload()}>{t("계정에 올리기", "Upload to account")}</button>
      </div>
    </>}
    {uploadFailed && <p role="alert">{t("올리지 못했어요. 이 브라우저의 사본은 그대로 있어요. 잠시 후 다시 시도하세요.",
      "Upload failed. This browser's copy is still here. Try again shortly.")}</p>}
    {confirm === "replace" && <ConfirmationDialog destructive
      title={t("계정의 이력서를 바꿀까요?", "Replace the résumé in your account?")}
      description={t("계정에 저장된 이력서가 이 브라우저 사본으로 바뀌고, 되돌릴 수 없어요.", "The résumé saved to your account will be replaced with this browser's copy. This can't be undone.")}
      confirmLabel={t("이 브라우저 사본으로 바꾸기", "Replace with this copy")}
      onConfirm={() => { setConfirm(""); return upload(); }} onDismiss={() => setConfirm("")}/>}
    {confirm === "discard" && <ConfirmationDialog destructive
      title={t("이 브라우저의 사본을 지울까요?", "Delete this browser's copy?")}
      description={t("계정에 저장된 이력서는 그대로예요. 지운 사본은 되돌릴 수 없어요.", "The résumé saved to your account stays as it is. A deleted copy can't be recovered.")}
      confirmLabel={t("브라우저 사본 지우기", "Delete browser copy")}
      onConfirm={discardAll} onDismiss={() => setConfirm("")}/>}
  </section>;
}
