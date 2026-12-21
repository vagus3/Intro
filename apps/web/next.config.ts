import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// HTTPS 뒤에서 운영할 때만 켠다(로컬에서 `next start`로 미리 볼 때 정적 파일이 https로 바뀌어 깨지는 것 방지)
const httpsOnly = process.env.HTTPS_ONLY === "1";
// Django API 주소. 브라우저는 Next.js와만 통신하고(같은 출처), Next.js가 Django로 넘긴다(BFF).
const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:8000";
// 정적 미리보기(STATIC_EXPORT=1): 서버 없이 화면만 보여 주는 빌드. API 연결·보안 헤더는 빠진다.
const staticExport = process.env.STATIC_EXPORT === "1";
// Docker 이미지 빌드(apps/web/Dockerfile): 실행에 필요한 파일만 .next/standalone으로 모은다.
const standalone = process.env.NEXT_STANDALONE === "1";

/**
 * 콘텐츠 보안 정책.
 * - 시안 단계: 정적 렌더링을 유지하려고 nonce 없이 'unsafe-inline'을 허용한다.
 * - 운영: 로그인 이후 화면은 어차피 동적이므로 proxy.ts에서 요청마다 nonce를 발급하는
 *   방식으로 바꾼다(docs/01-security.md 참고).
 * - 'wasm-unsafe-eval': Rust 글자수 엔진(WebAssembly) 컴파일에 필요하다.
 * - 토스페이먼츠: 결제위젯 SDK(js.tosspayments.com)와 위젯·결제창 iframe, SDK의 API 호출을 허용한다.
 */
const TOSS = "https://*.tosspayments.com";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://js.tosspayments.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self' ${TOSS}`,
  // 'self': 지원서 예시 양식(/bridge/sample-*.html)을 iframe으로 보여 준다
  `frame-src 'self' ${TOSS}`,
  "object-src 'none'",
  "base-uri 'self'",
  // 소셜 로그인은 Django가 폼 제출을 각 제공자의 로그인 화면으로 넘긴다(form-action은 리다이렉트 대상에도 적용됨)
  "form-action 'self' https://kauth.kakao.com https://nid.naver.com https://accounts.google.com",
  "frame-ancestors 'none'",
  ...(httpsOnly ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(httpsOnly ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  ...(staticExport ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } } : {}),
  ...(standalone && !staticExport ? { output: "standalone" as const } : {}),
  // 정적 내보내기는 Cache Components와 함께 쓸 수 없어 미리보기 빌드에서만 끈다.
  cacheComponents: !staticExport,
  partialPrefetching: !staticExport,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(staticExport
    ? {}
    : {
        // 지원서 목록(/applications)은 지원 현황(/overview)으로 합쳤다. 작성실(/applications/[id])은 그대로.
        // 정적 미리보기에서는 redirects가 동작하지 않아 app/(app)/applications/page.tsx가 안내와 링크를 보여 준다.
        // 보안 센터(/settings/security)는 목데이터 화면이라 지웠다. 패스키·로그아웃·탈퇴는 계정 화면에 있다.
        // 정적 미리보기에서는 redirects가 동작하지 않아 옛 주소는 404가 된다(들어오는 링크 없음).
        async redirects() {
          return [
            { source: "/applications", destination: "/overview", permanent: false },
            { source: "/settings/security", destination: "/settings/account", permanent: false },
          ];
        },
        async headers() {
          const samplePolicy = csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
          return [
            { source: "/(.*)", headers: securityHeaders },
            // 서비스 워커는 항상 최신을 받아야 알림 처리 변경이 바로 반영된다
            { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
            ...["sample-career", "sample-essay", "sample-ja", "sample-en"].map(name => ({
              source: "/bridge/" + name + ".html",
              headers: [{ key: "Content-Security-Policy", value: samplePolicy }],
            })),
          ];
        },
        async rewrites() {
          return [
            { source: "/api/v1/:path*", destination: `${API_ORIGIN}/api/v1/:path*` },
            // AI 에이전트용 API(Bearer 토큰). 사용자가 에이전트에게 알려 주는 주소가 웹과 같은 출처다
            { source: "/api/agent/:path*", destination: `${API_ORIGIN}/api/agent/:path*` },
            // OAuth 연결용 메타데이터(MCP 클라이언트가 인가 서버를 찾는 주소)
            { source: "/.well-known/oauth-protected-resource/:path*", destination: `${API_ORIGIN}/.well-known/oauth-protected-resource/:path*` },
            { source: "/.well-known/oauth-protected-resource", destination: `${API_ORIGIN}/.well-known/oauth-protected-resource` },
            { source: "/.well-known/oauth-authorization-server", destination: `${API_ORIGIN}/.well-known/oauth-authorization-server` },
            { source: "/_allauth/:path*", destination: `${API_ORIGIN}/_allauth/:path*` },
            { source: "/accounts/:path*", destination: `${API_ORIGIN}/accounts/:path*` },
          ];
        },
      }),
};

export default nextConfig;
