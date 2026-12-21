import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// 로그인 후 화면·결제·API는 검색 결과에 노출할 이유가 없다
const disallow = [
  "/api/", "/_allauth/", "/accounts/", "/checkout", "/oauth/",
  "/dashboard", "/overview", "/applications", "/apply-assist", "/guide", "/help",
  "/job-sites", "/postings", "/settings", "/vault", "/writing-preferences",
];

// AI 검색·답변·에이전트 크롤러. 공개 소개 페이지는 읽어도 되고, 앱 화면은 일반 규칙과 똑같이 막는다.
// 학습용 수집을 막고 싶으면 GPTBot·Google-Extended·CCBot 같은 학습 전용 봇만 이 목록에서 빼 disallow: "/"로 옮긴다.
const aiCrawlers = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended",
];

// 에이전트용 API 문서는 공개한다(개인정보 없음). /api/ 전체 차단보다 구체적인 허용이 우선한다.
const agentDocs = ["/api/agent/v1/docs", "/api/agent/v1/openapi.json"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ["/", ...agentDocs], disallow },
      { userAgent: aiCrawlers, allow: ["/", ...agentDocs], disallow },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
