"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Alert, type AlertTone } from "./ui-feedback";

/**
 * 일반 모달. 네이티브 <dialog>의 showModal()을 써서 포커스 가두기, Esc 닫기, 배경 비활성화를 브라우저에 맡긴다.
 * 되돌릴 수 없는 선택은 ConfirmationDialog를 쓴다.
 */
export function Modal({
  title, children, footer, onClose, closeLabel = "닫기",
}: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; closeLabel?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = ref.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="m-auto w-[min(92vw,32rem)] rounded-sheet border border-rule bg-sheet p-0 text-ink shadow-float backdrop:bg-ink/40"
    >
      <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
        <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        <button
          type="button" onClick={onClose} aria-label={closeLabel}
          className="-mr-1 inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-soft hover:bg-desk hover:text-ink"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="px-5 py-4 text-sm text-ink-soft">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-rule px-5 py-3">{footer}</div>}
    </dialog>,
    document.body,
  );
}

type ToastItem = { id: number; tone: AlertTone; title: string; body?: string };
type ToastApi = { show: (toast: Omit<ToastItem, "id">, ms?: number) => void };
const ToastContext = createContext<ToastApi | null>(null);

/** 앱 최상단에 한 번 감싼다. 토스트는 사용자가 한 일의 결과를 잠깐 알릴 때만 쓰고, 해야 할 일이 있으면 Alert를 쓴다. */
export function ToastProvider({ children, dismissLabel = "닫기" }: { children: ReactNode; dismissLabel?: string }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(0);
  const timers = useRef(new Map<number, number>());
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);
  const show = useCallback<ToastApi["show"]>((toast, ms = 5000) => {
    const id = ++next.current;
    setItems((list) => [...list.slice(-2), { ...toast, id }]);
    // 오류는 읽을 시간을 더 준다.
    timers.current.set(id, window.setTimeout(() => dismiss(id), toast.tone === "danger" ? Math.max(ms, 8000) : ms));
  }, [dismiss]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((item) => (
          <Alert
            key={item.id} tone={item.tone} title={item.title} onDismiss={() => dismiss(item.id)} dismissLabel={dismissLabel}
            className="pointer-events-auto w-full max-w-md bg-sheet shadow-float"
          >
            {item.body}
          </Alert>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast는 ToastProvider 안에서만 쓸 수 있어요.");
  return api;
}

/** 로딩 자리 표시. 움직임 줄이기 설정에서는 깜빡이지 않는다. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx("animate-pulse rounded-control bg-rule/70", className)} />;
}

export type TabItem = { id: string; label: ReactNode; panel: ReactNode };

/** 키보드(←→, Home, End)로 이동하는 탭. 주소가 바뀌는 탭은 이 컴포넌트 대신 링크 탭(.writing-tabs)을 쓴다. */
export function Tabs({ items, label, initial }: { items: TabItem[]; label: string; initial?: string }) {
  const base = useId();
  const [active, setActive] = useState(initial ?? items[0]?.id);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  function move(index: number) {
    const target = items[(index + items.length) % items.length];
    setActive(target.id);
    refs.current.get(target.id)?.focus();
  }
  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-rule">
        {items.map((item, index) => {
          const selected = item.id === active;
          return (
            <button
              key={item.id} type="button" role="tab" id={`${base}-t-${item.id}`} aria-selected={selected}
              aria-controls={`${base}-p-${item.id}`} tabIndex={selected ? 0 : -1}
              ref={(node) => { if (node) refs.current.set(item.id, node); else refs.current.delete(item.id); }}
              onClick={() => setActive(item.id)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") { event.preventDefault(); move(index + 1); }
                else if (event.key === "ArrowLeft") { event.preventDefault(); move(index - 1); }
                else if (event.key === "Home") { event.preventDefault(); move(0); }
                else if (event.key === "End") { event.preventDefault(); move(items.length - 1); }
              }}
              className={clsx(
                "-mb-px h-10 border-b-2 px-3.5 text-sm font-medium",
                selected ? "border-accent text-accent" : "border-transparent text-ink-soft hover:text-ink",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div
          key={item.id} role="tabpanel" id={`${base}-p-${item.id}`} aria-labelledby={`${base}-t-${item.id}`}
          hidden={item.id !== active} className="pt-4"
        >
          {item.id === active && item.panel}
        </div>
      ))}
    </div>
  );
}
