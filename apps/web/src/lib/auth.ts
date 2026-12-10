/**
 * django-allauth 헤드리스(브라우저 클라이언트) API.
 * 같은 출처의 /_allauth/* 를 Next.js rewrites가 Django로 넘긴다(next.config.ts).
 * 세션 쿠키는 HttpOnly라 JS에서 읽을 수 없고, 상태를 바꾸는 요청에는 CSRF 토큰을 붙인다.
 * API 서버에 닿지 않으면(정적 배포, 서버 꺼짐) AuthUnavailableError를 던진다.
 */
const BASE = "/_allauth/browser/v1";

export type AuthUser = { id: string; email: string; display: string; has_usable_password: boolean };
export type Flow = { id: string; is_pending?: boolean; provider?: { id: string; name: string } };
export type AuthError = { message: string; code: string; param?: string };
export type AuthResult = {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  meta?: { is_authenticated?: boolean };
  errors?: AuthError[];
};
export type Provider = { id: string; name: string; flows: string[] };
export type AuthConfig = {
  account: { is_open_for_signup: boolean; login_by_code_enabled: boolean };
  socialaccount?: { providers: Provider[] };
  mfa?: { supported_types: string[]; passkey_login_enabled?: boolean };
};
export type Authenticator = { id: string | number; type: string; name?: string; created_at: number; last_used_at: number | null };

export class AuthUnavailableError extends Error {
  constructor() {
    super("auth_unavailable");
  }
}

export function csrfToken(): string {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export async function authRequest(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<AuthResult> {
  if (method !== "GET" && !csrfToken()) await authRequest("GET", "/config");
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(method === "GET" ? {} : { "X-CSRFToken": csrfToken() }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AuthUnavailableError();
  }
  if (!(res.headers.get("content-type") || "").includes("json")) throw new AuthUnavailableError();
  return (await res.json()) as AuthResult;
}

export const isAuthenticated = (result: AuthResult) => result.status === 200 && Boolean(result.meta?.is_authenticated);
export const pendingFlow = (result: AuthResult): Flow | undefined =>
  (result.data?.flows as Flow[] | undefined)?.find(flow => flow.is_pending);
/** 로그인은 돼 있지만 민감한 작업 전에 본인 확인(재인증)이 필요한 응답 */
export const needsReauth = (result: AuthResult) => result.status === 401 && Boolean(result.meta?.is_authenticated);
export function errorMessage(result: AuthResult, fallback: string) {
  return result.errors?.[0]?.message || fallback;
}

export const getConfig = () => authRequest("GET", "/config");
export const getSession = () => authRequest("GET", "/auth/session");
export const logout = () => authRequest("DELETE", "/auth/session");

export const signup = (email: string) => authRequest("POST", "/auth/signup", { email });
export const verifyEmail = (code: string) => authRequest("POST", "/auth/email/verify", { key: code.trim().toUpperCase() });
export const providerSignup = (email: string) => authRequest("POST", "/auth/provider/signup", { email });
export const requestLoginCode = (email: string) => authRequest("POST", "/auth/code/request", { email });
export const confirmLoginCode = (code: string) => authRequest("POST", "/auth/code/confirm", { code: code.trim().toUpperCase() });
export const requestReauthCode = (email: string) => authRequest("POST", "/auth/reauthenticate/code/request", { email });
export const confirmReauthCode = (code: string) =>
  authRequest("POST", "/auth/reauthenticate/code/confirm", { code: code.trim().toUpperCase() });

export const listAuthenticators = () => authRequest("GET", "/account/authenticators");
export const removePasskeys = (ids: (string | number)[]) =>
  authRequest("DELETE", "/account/authenticators/webauthn", { authenticators: ids });

// ---------------------------------------------------------------------------
// 패스키(WebAuthn). 서버가 준 JSON 옵션을 브라우저 표준 함수로 풀고, 결과도 표준 toJSON()으로 보낸다.
// ---------------------------------------------------------------------------
type JsonCredentialStatics = {
  parseRequestOptionsFromJSON(options: unknown): PublicKeyCredentialRequestOptions;
  parseCreationOptionsFromJSON(options: unknown): PublicKeyCredentialCreationOptions;
};
type JsonCredential = PublicKeyCredential & { toJSON(): unknown };

export function passkeysSupported() {
  if (typeof window === "undefined" || !("PublicKeyCredential" in window)) return false;
  const statics = window.PublicKeyCredential as unknown as Partial<JsonCredentialStatics>;
  return typeof statics.parseRequestOptionsFromJSON === "function" && typeof statics.parseCreationOptionsFromJSON === "function";
}

const statics = () => window.PublicKeyCredential as unknown as JsonCredentialStatics;

async function assertion(requestOptions: { publicKey: unknown }) {
  const publicKey = statics().parseRequestOptionsFromJSON(requestOptions.publicKey);
  const credential = (await navigator.credentials.get({ publicKey })) as JsonCredential | null;
  if (!credential) throw new Error("passkey_cancelled");
  return credential.toJSON();
}

async function passkeyRoundTrip(path: string) {
  const options = await authRequest("GET", path);
  if (options.status !== 200) return options;
  return authRequest("POST", path, { credential: await assertion(options.data.request_options) });
}

export const passkeyLogin = () => passkeyRoundTrip("/auth/webauthn/login");
/** 패스키를 등록한 계정은 이메일 코드·소셜 로그인 뒤 한 번 더 확인한다(2단계 인증). */
export const mfaWithPasskey = () => passkeyRoundTrip("/auth/webauthn/authenticate");
export const mfaWithRecoveryCode = (code: string) => authRequest("POST", "/auth/2fa/authenticate", { code: code.trim() });
export const getRecoveryCodes = () => authRequest("GET", "/account/authenticators/recovery-codes");
export const regenerateRecoveryCodes = () => authRequest("POST", "/account/authenticators/recovery-codes");
export const passkeyReauth = () => passkeyRoundTrip("/auth/webauthn/reauthenticate");

export async function addPasskey(name: string): Promise<AuthResult> {
  const options = await authRequest("GET", "/account/authenticators/webauthn?passwordless");
  if (options.status !== 200) return options;
  const publicKey = statics().parseCreationOptionsFromJSON(options.data.creation_options.publicKey);
  const credential = (await navigator.credentials.create({ publicKey })) as JsonCredential | null;
  if (!credential) throw new Error("passkey_cancelled");
  return authRequest("POST", "/account/authenticators/webauthn", { name, credential: credential.toJSON(), passwordless: true });
}

// ---------------------------------------------------------------------------
// 소셜 로그인: 서버로 폼을 제출하면 Django가 제공자 로그인 화면으로 보낸다(최상위 이동이 필요해 fetch를 쓰지 않음).
// ---------------------------------------------------------------------------
export function redirectToProvider(provider: string, callbackPath: string) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = BASE + "/auth/provider/redirect";
  const fields = { provider, callback_url: callbackPath, process: "login", csrfmiddlewaretoken: csrfToken() };
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** 주소에 지정된 돌아갈 곳. 같은 사이트 안의 경로만 허용한다(오픈 리다이렉트 방지). 없으면 null. */
export function explicitNext(): string | null {
  const next = new URLSearchParams(window.location.search).get("next") || "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

/** 로그인 뒤 돌아갈 주소. */
export function nextPath(fallback = "/dashboard") {
  return explicitNext() ?? fallback;
}

/** 탈퇴할 때 이 브라우저에 남은 이력서·첨부 파일·설정을 지운다. */
export async function clearLocalData() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("intro.")) localStorage.removeItem(key);
  } catch {
    /* 저장소를 쓸 수 없는 환경이면 지울 것도 없다. */
  }
  await new Promise<void>(resolve => {
    try {
      const request = indexedDB.deleteDatabase("intro-resume-evidence");
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
  window.dispatchEvent(new Event("intro-resume-changed"));
}
