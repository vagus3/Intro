// 사이트 주소(절대 URL이 필요한 OG 이미지·sitemap·canonical에 쓴다). 운영에서는 SITE_URL로 지정한다.
export const SITE_URL = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const SITE_NAME = "intro";
export const SITE_DESCRIPTION =
  "경험을 한 곳에 정리해 두고, 공고마다 문항과 글자수 규칙에 맞춰 자기소개서 초안을 만드는 작성 도구.";

/** 검색에 노출할 공개 페이지. sitemap과 robots가 함께 쓴다. */
export const PUBLIC_PATHS = ["/", "/pricing", "/auth/login", "/auth/signup"] as const;
