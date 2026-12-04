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
        <Link href="/apply-assist">{t("채용 양식에 작성", "Fill an application")}</Link>
      </nav>
      <div className="landing-account">
        {session.status === "authenticated"
          ? <Link href="/settings/account" className="landing-login">{t("계정", "Account")}</Link>
          : <Link href="/auth/login" className="landing-login">{t("로그인", "Sign in")}</Link>}
        <Link href="/dashboard" className="nav-action">{t("내 자기소개서", "My résumé")}</Link>
      </div>
    </header>
  );
}
