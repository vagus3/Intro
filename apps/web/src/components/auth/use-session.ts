"use client";

import { useSyncExternalStore } from "react";

import { AuthUnavailableError, getSession, isAuthenticated, type AuthResult, type AuthUser } from "@/lib/auth";

export type SessionState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "anonymous"; result: AuthResult }
  | { status: "authenticated"; user: AuthUser; result: AuthResult };

const LOADING: SessionState = { status: "loading" };
let state: SessionState = LOADING;
let started = false;
const listeners = new Set<() => void>();

function emit(next: SessionState) {
  state = next;
  for (const listener of listeners) listener();
}

/** 로그인·로그아웃·탈퇴 응답을 받으면 바로 화면 상태에 반영한다. */
export function applySession(result: AuthResult) {
  if (isAuthenticated(result) && result.data?.user) emit({ status: "authenticated", user: result.data.user, result });
  else emit({ status: "anonymous", result });
}

export async function refreshSession() {
  try {
    applySession(await getSession());
  } catch (error) {
    if (error instanceof AuthUnavailableError) emit({ status: "unavailable" });
    else throw error;
  }
}

export function markUnavailable() {
  emit({ status: "unavailable" });
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void refreshSession();
  }
  return () => listeners.delete(listener);
}

/** 지금의 세션 상태(화면 밖의 저장소 엔진이 읽는다). */
export function getSessionState(): SessionState {
  return state;
}

export function useSession(): SessionState {
  return useSyncExternalStore(subscribeSession, getSessionState, () => LOADING);
}
