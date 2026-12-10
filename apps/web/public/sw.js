/* intro 서비스 워커: 웹 푸시 알림만 담당한다.
 * - 캐시는 하지 않는다. 자기소개서 내용이 오래된 복사본으로 보이지 않도록 모든 요청은 네트워크로 간다.
 * - fetch 핸들러는 설치 조건을 맞추기 위한 빈 핸들러다.
 * - 알림 본문에는 작성 내용이 들어가지 않는다(서버가 제목과 짧은 안내만 보낸다).
 */

const SAFE_TEXT = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const SAFE_PATH = (value) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/dashboard";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = SAFE_TEXT(data.title, 80) || "intro";
  const body = SAFE_TEXT(data.body, 160);
  const url = SAFE_PATH(data.url);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // 앱이 화면에 떠 있으면 시스템 알림 대신 앱 안 토스트로 알린다
      const visible = windows.filter((client) => client.visibilityState === "visible");
      if (visible.length > 0) {
        visible.forEach((client) => client.postMessage({ type: "intro-push", title, body }));
        return;
      }
      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: "intro-job",
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = SAFE_PATH(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if (client.url && new URL(client.url).pathname !== url && "navigate" in client) {
            await client.navigate(url);
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
