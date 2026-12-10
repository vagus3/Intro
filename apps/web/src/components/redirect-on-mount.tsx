"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * 마운트되면 href로 바꿔 이동한다. 정적 미리보기 전용: 일반 빌드에서는 next.config.ts의 redirects가 먼저 처리한다.
 */
export function RedirectOnMount({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(href);
  }, [router, href]);
  return null;
}
