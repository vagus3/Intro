"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { notifyCompleted, useCopy } from "./display-preferences";

/** 서비스 워커 등록과, 워커가 화면에 떠 있는 앱으로 보내는 알림 메시지 받기. 화면은 그리지 않는다. */
export function PushRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; title?: string; body?: string } | null;
      if (data?.type === "intro-push") notifyCompleted(data.body || data.title || "");
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  return null;
}

type PushState = "loading" | "unsupported" | "blocked" | "off" | "on";

function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** base64url 공개키를 구독에 쓰는 바이트 배열로 바꾼다. */
function keyBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function currentState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? "on" : "off";
}

async function enable(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("denied");
  const { publicKey } = await api<{ publicKey: string }>("/push/config");
  const registration =
    (await navigator.serviceWorker.getRegistration("/")) ??
    (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await navigator.serviceWorker.ready;
  // 공개키가 바뀌었을 수 있으므로 기존 구독이 있으면 먼저 지운다
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  const json = subscription.toJSON();
  try {
    await api("/push/subscriptions", {
      method: "POST",
      body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
    });
  } catch (error) {
    await subscription.unsubscribe(); // 서버에 저장하지 못했으면 브라우저 쪽 구독도 되돌린다
    throw error;
  }
}

async function disable(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await api("/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(
    () => undefined, // 로그아웃 상태여도 이 기기의 구독은 지운다
  );
  await subscription.unsubscribe();
}

export function PushAlertRow() {
  const t = useCopy();
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    currentState()
      .then(next => alive && setState(next))
      .catch(() => alive && setState("off"));
    return () => {
      alive = false;
    };
  }, []);

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    try {
      if (state === "on") {
        await disable();
        setState("off");
        setMessage(t("푸시 알림을 껐어요.", "Push alerts are off."));
      } else {
        await enable();
        setState("on");
        setMessage(t("이 기기에 푸시 알림을 켰어요.", "Push alerts are on for this device."));
      }
    } catch (error) {
      if (error instanceof Error && error.message === "denied") {
        setState("blocked");
        setMessage(t("브라우저에서 알림이 허용되지 않았어요.", "The browser did not allow notifications."));
      } else if (error instanceof ApiError && error.status === 503) {
        setMessage(t("서버에 푸시 설정이 아직 없어요.", "Push is not configured on the server yet."));
      } else if (error instanceof ApiError && error.status === 401) {
        setMessage(t("로그인한 뒤에 켤 수 있어요.", "Sign in to turn on push alerts."));
      } else {
        setMessage(t("알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.", "Could not change the alert setting. Try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  const help =
    state === "unsupported"
      ? t(
          "이 브라우저는 푸시 알림을 지원하지 않아요. iPhone은 Safari에서 홈 화면에 추가한 뒤 켤 수 있어요.",
          "This browser does not support push alerts. On iPhone, add the app to your Home Screen from Safari first.",
        )
      : state === "blocked"
        ? t("이 사이트의 알림이 브라우저 설정에서 막혀 있어요. 허용한 뒤 다시 켜 주세요.", "Notifications for this site are blocked in browser settings. Allow them, then turn this on again.")
        : state === "on"
          ? t("이 기기에서 초안 생성이 끝나면 알려 드려요. 앱을 닫아도 받을 수 있어요.", "This device gets a message when a draft finishes, even if the app is closed.")
          : t("자기소개서 초안 생성이 끝나면 알려 드려요. 앱을 닫아도 받을 수 있어요.", "Get a message when a draft finishes, even if the app is closed.");

  const disabled = busy || state === "loading" || state === "unsupported" || state === "blocked";
  const label = busy ? t("처리 중…", "Working…") : state === "on" ? t("끄기", "Turn off") : t("켜기", "Turn on");

  return (
    <div className="setting-row">
      <div>
        <label id="push-alerts-label" htmlFor="push-alerts">{t("작업 완료 푸시 알림", "Push alerts when work finishes")}</label>
        <p id="push-alerts-help">{help}</p>
      </div>
      <button id="push-alerts" type="button" className={state === "on" ? "auth-secondary" : "action-solid"}
        aria-describedby="push-alerts-help" aria-pressed={state === "on"} disabled={disabled} onClick={toggle}>
        {label}
      </button>
      {message && <p role="status" className="settings-status">{message}</p>}
    </div>
  );
}
