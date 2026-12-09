/**
 * Django API 클라이언트(브라우저용). 같은 출처의 /api/v1/* 로 호출하면 Next.js rewrites가 Django로 넘긴다.
 * 세션 쿠키는 HttpOnly라 JS에서 읽을 수 없고, 상태 변경 요청에는 CSRF 토큰을 붙인다.
 */
function csrfToken(): string {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
    /** 서버가 함께 보낸 오류 코드(예: identity_required, daily_limit). 없으면 빈 값. */
    public code = "",
  ) {
    super(detail);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers.set("X-CSRFToken", csrfToken());

  const res = await fetch(`/api/v1${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    // 401 + reauthentication_required → allauth 재인증(패스키) 흐름을 띄운다
    throw new ApiError(res.status, body.detail ?? res.statusText, typeof body.code === "string" ? body.code : "");
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

type SseHandlers = { delta: (text: string) => void; done: (data: unknown) => void; error: (detail: string, code?: string) => void };

/** POST 후 Server-Sent Events(delta/done/error)를 읽어 콜백으로 넘긴다. 한도(429)는 code와 함께 error로. */
async function postSse(path: string, body: unknown, on: SseHandlers, signal?: AbortSignal) {
  const res = await fetch(`/api/v1${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
    credentials: "same-origin",
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.json().catch(() => null) as { detail?: string; code?: string } | null;
    on.error(detail?.detail ?? `요청 실패 (${res.status})`, detail?.code ?? String(res.status));
    return;
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const event = block.match(/^event: (.+)$/m)?.[1];
      const data = JSON.parse(block.match(/^data: (.+)$/m)?.[1] ?? "{}");
      if (event === "delta") on.delta(data.text);
      else if (event === "done") on.done(data);
      else if (event === "error") on.error(data.detail);
    }
  }
}

/** 서버 공고에 묶인 AI 초안 스트림(SSE). 결과는 답변 버전으로 저장된다. */
export async function streamDraft(
  answerId: string,
  body: { experience_ids?: string[]; tone?: string },
  on: SseHandlers,
) {
  await postSse(`/answers/${answerId}/generate`, body, on);
}

/** 작업실 초안 스트림(SSE). 요청에 담은 경험으로만 쓰고 서버에 저장하지 않는다. */
export async function streamWorkspaceDraft(body: unknown, on: SseHandlers, signal?: AbortSignal) {
  await postSse("/ai/draft", body, on, signal);
}
