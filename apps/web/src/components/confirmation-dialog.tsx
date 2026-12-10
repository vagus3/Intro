"use client";

import { Check, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCopy } from "./display-preferences";

type Props = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  fallbackFocusId?: string;
  failureMessage?: string;
  /** Extra choices shown between the description and the buttons. */
  children?: ReactNode;
  onConfirm: () => void | Promise<void>;
  onDismiss: () => void;
};

function outside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX >= box.right ||
    event.clientY < box.top || event.clientY >= box.bottom;
}

export function ConfirmationDialog({
  title, description, confirmLabel, destructive, fallbackFocusId, failureMessage, children, onConfirm, onDismiss,
}: Props) {
  const t = useCopy();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const backdropPress = useRef(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const Icon = destructive ? Trash2 : Check;

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    cancelButton.current?.focus({ preventScroll: true });
    return () => {
      element.close();
      // A confirmed deletion can remove the button that opened the dialog.
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        if (document.activeElement === document.body && fallbackFocusId) {
          document.getElementById(fallbackFocusId)?.focus();
        }
      });
    };
  }, [fallbackFocusId]);

  useLayoutEffect(() => {
    if (failed) cancelButton.current?.focus();
  }, [failed]);

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setWorking(true);
    setFailed(false);
    try {
      await onConfirm();
      onDismiss();
    } catch {
      pending.current = false;
      setWorking(false);
      setFailed(true);
    }
  }

  return createPortal(
    <dialog ref={dialog} className="confirm-dialog" data-destructive={destructive || undefined}
      aria-labelledby={id + "-title"} aria-describedby={id + "-description"} lang={t("ko", "en")}
      onCancel={event => { event.preventDefault(); if (!pending.current) onDismiss(); }}
      onPointerDown={event => { backdropPress.current = outside(event); }}
      onPointerCancel={() => { backdropPress.current = false; }}
      onClick={event => {
        if (backdropPress.current && outside(event) && !pending.current) onDismiss();
        backdropPress.current = false;
      }}>
      <span className="confirm-symbol" aria-hidden="true"><Icon size={21}/></span>
      <h2 id={id + "-title"}>{title}</h2>
      <p id={id + "-description"}>{description}</p>
      {children}
      {failed && <p role="alert">{failureMessage || t("처리하지 못했어요. 다시 시도해 주세요.", "Could not complete the action. Please try again.")}</p>}
      <div className="confirm-actions" aria-busy={working}>
        <button ref={cancelButton} type="button" disabled={working} onClick={onDismiss}>{t("취소", "Cancel")}</button>
        <button type="button" disabled={working} onClick={confirm}>{working ? t("처리 중…", "Working…") : confirmLabel}</button>
      </div>
    </dialog>, document.body,
  );
}
