"use client";

import Link from "next/link";
import { applicationLinks } from "@/lib/workspace-navigation";
import { useCopy } from "../display-preferences";
import { useSession } from "../auth/use-session";
import { Wordmark } from "../wordmark";

export function LandingHeader() {
  const t = useCopy();
  const session = useSession();

  return (
    <header className="landing-nav wrap" lang={t("ko", "en")}>
      <Link href="/" className="landing-brand" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={26}/></Link>
      <nav className="landing-feature-nav" aria-label={t("플랫폼 주요 기능", "Workspace features")}>
        {applicationLinks.map(({ href, label, en }) => (
          <Link key={href} href={href}>{t(label, en)}</Link>
        ))}
        <Link href="/pricing">{t("요금제", "Pricing")}</Link>
      </nav>
      {/* 로그인 전에는 "로그인 · 회원가입" 하나만, 로그인한 뒤에는 계정과 "내 이력서"를 보여 준다. */}
      <div className="landing-account">
        {session.status === "authenticated" ? (
          <>
            <Link href="/settings/account" className="landing-login">{t("계정", "Account")}</Link>
            <Link href="/dashboard" className="nav-action">{t("내 이력서", "My résumé")}</Link>
          </>
        ) : session.status === "loading" ? (
          // 로그인 상태를 확인하는 동안에는 자리만 잡아 두어 버튼이 바뀌며 흔들리지 않게 한다.
          <span className="nav-action invisible" aria-hidden="true">{t("로그인 · 회원가입", "Sign in · Sign up")}</span>
        ) : (
          <Link href="/auth/login" className="nav-action">{t("로그인 · 회원가입", "Sign in · Sign up")}</Link>
        )}
      </div>
    </header>
  );
}
