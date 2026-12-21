import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // 로그인 후 화면·결제·API는 검색 결과에 노출할 이유가 없다
      disallow: [
        "/api/", "/_allauth/", "/accounts/", "/checkout",
        "/dashboard", "/overview", "/applications", "/apply-assist", "/guide", "/help",
        "/job-sites", "/postings", "/settings", "/vault", "/writing-preferences",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
