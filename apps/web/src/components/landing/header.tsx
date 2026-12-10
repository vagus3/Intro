"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { useCopy } from "../display-preferences";
import { useSession } from "../auth/use-session";
import { Wordmark } from "../wordmark";

function subscribeScroll(notify: () => void) {
  window.addEventListener("scroll", notify, { passive: true });
  return () => window.removeEventListener("scroll", notify);
}

/**
 * 랜딩 머리. 기능별 탭 대신 '서비스 이용하러 가기' 하나로 플랫폼(내 이력서)에 들어간다.
 * 로그인·회원가입 링크는 두지 않는다: 로그인 전에는 플랫폼 화면 위에 가입 안내가 뜨고(닫고 Free로 써도 된다),
 * 로그인한 뒤에는 "계정"이 그 옆에 보인다. 스크롤하면 아래 선이 생긴다.
 */
export function LandingHeader() {
  const t = useCopy();
  const session = useSession();
  const scrolled = useSyncExternalStore(subscribeScroll, () => window.scrollY > 8, () => false);
  const authenticated = session.status === "authenticated";

  return (
    <header className="landing-nav" data-scrolled={scrolled || undefined} lang={t("ko", "en")}>
      <div className="landing-nav-inner wrap">
        <Link href="/" className="landing-brand" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={26}/></Link>
        <div className="landing-account">
          {authenticated && <Link href="/settings/account" className="landing-login">{t("계정", "Account")}</Link>}
          <Link href={authenticated ? "/dashboard" : "/dashboard?welcome=1"} className="nav-action">
            {t("서비스 이용하러 가기", "Go to the app")}<ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
