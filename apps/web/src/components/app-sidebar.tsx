"use client";

import clsx from "clsx";
import { BookOpen, Gauge, LifeBuoy, LogIn, NotebookPen, Lock, Menu, Settings, ShieldCheck, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useCopy } from "./display-preferences";
import { useSession } from "./auth/use-session";
import { PlanBadge } from "./billing/billing-settings";
import { usePlan } from "./billing/plan-cards";
import { Wordmark } from "@/components/wordmark";
import { applicationLinks } from "@/lib/workspace-navigation";

const NAV = [
  { href: "/dashboard", label: "이력서", en:"Résumé", icon: NotebookPen },
  ...applicationLinks,
  { href: "/guide", label: "사용 가이드", en:"User guide", icon: BookOpen },
  { href: "/help", label: "고객센터", en: "Help center", icon: LifeBuoy },
  { href: "/settings/billing", label: "구독·사용량", en:"Plan & usage", icon: Gauge },
  { href: "/settings/system", label: "시스템 설정", en:"System settings", icon: Settings },
  { href: "/settings/security", label: "보안 센터", en:"Security", icon: ShieldCheck },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useCopy();
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, en, icon: Icon }) => {
        // 지원서 목록을 지원 현황에 합쳐 작성실에서는 지원 현황을 표시
        const active = pathname === href || pathname.startsWith(href + "/") || (href === "/dashboard" && ["/apply-assist","/writing-preferences"].includes(pathname)) || (href === "/overview" && pathname.startsWith("/applications/"));
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "flex h-10 items-center gap-3 rounded-control px-3 text-[0.9375rem] transition-colors",
                active ? "bg-accent-wash font-semibold text-accent" : "text-ink-soft hover:bg-desk hover:text-accent",
              )}
            >
              <Icon size={18} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
              {t(label,en)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function SealNote() {
  const t = useCopy();
  const session = useSession();
  return (
    <Link
      href="/settings/privacy"
      className="flex items-start gap-2.5 rounded-control border border-rule bg-sheet/70 p-3 text-2xs text-ink-soft hover:border-rule-strong"
    >
      <Lock size={15} className="mt-0.5 shrink-0 text-grid-ink" aria-hidden="true" />
      <span>
        <span className="block font-medium text-ink">{t("내 기록의 저장 위치","Where your data lives")}</span>
        {session.status === "authenticated"
          ? t("이력서는 계정에 암호화해 저장돼요.", "Your résumé is saved to your account, encrypted.")
          : t("이력서는 이 브라우저에 보관돼요.", "Your résumé is saved in this browser.")}
      </span>
    </Link>
  );
}

/** 로그인 상태: 로그인했으면 계정 관리, 아니면 로그인·회원가입으로 안내한다. */
function AccountLink({ onNavigate }: { onNavigate?: () => void }) {
  const t = useCopy();
  const { session, me } = usePlan();
  const pathname = usePathname();
  if (session.status === "loading") return <div className="account-link account-link-loading" aria-hidden="true" />;
  if (session.status === "authenticated") {
    // 등급을 아직 못 읽었거나 구독이 없으면 Free로 표시한다.
    return (
      <Link href="/settings/account" onClick={onNavigate} className="account-link" aria-current={pathname === "/settings/account" ? "page" : undefined}>
        <UserRound size={18} aria-hidden="true" />
        <span><span className="account-title"><strong>{t("계정","Account")}</strong><PlanBadge plan={me?.plan ?? "free"} trial={me?.trial} /></span>
          <small>{session.user.email}</small></span>
      </Link>
    );
  }
  return (
    <Link href={"/auth/login?next=" + encodeURIComponent(pathname)} onClick={onNavigate} className="account-link">
      <LogIn size={18} aria-hidden="true" />
      <span><strong>{t("로그인 · 회원가입","Sign in · Sign up")}</strong>
        <small>{session.status === "unavailable" ? t("로그인 서버 연결 전","Sign-in server offline") : t("로그인 없이도 이 브라우저에 저장돼요","Works without an account")}</small></span>
    </Link>
  );
}

export function AppSidebar() {
  const [open, setOpen] = useState(false);
  const t = useCopy();
  return (
    <>
      {/* 데스크톱 */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 border-r border-rule bg-sheet px-4 py-6 lg:flex">
        <Link href="/" className="px-2" aria-label={t("intro 첫 화면","intro home")}>
          <Wordmark />
        </Link>
        <nav aria-label={t("주 메뉴","Main menu")} className="flex-1">
          <NavList />
        </nav>
        <div className="flex flex-col gap-2"><AccountLink /><SealNote /></div>
      </aside>

      {/* 모바일 */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-rule bg-sheet/95 px-4 backdrop-blur lg:hidden">
        <Link href="/" aria-label={t("intro 첫 화면","intro home")}>
          <Wordmark size={20} />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-control text-ink"
          aria-label={t("메뉴 열기","Open menu")}
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          <Menu size={20} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="메뉴" id="mobile-nav">
          <button type="button" className="absolute inset-0 bg-ink/30" aria-label={t("메뉴 닫기","Close menu")} onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-8 bg-sheet px-4 py-5 shadow-xl">
            <div className="flex items-center justify-between px-2">
              <Link href="/" onClick={() => setOpen(false)} aria-label={t("intro 첫 화면","intro home")}><Wordmark size={20} /></Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-control"
                aria-label={t("메뉴 닫기","Close menu")}
              >
                <X size={20} />
              </button>
            </div>
            <nav aria-label={t("주 메뉴","Main menu")} className="flex-1">
              <NavList onNavigate={() => setOpen(false)} />
            </nav>
            <div className="flex flex-col gap-2"><AccountLink onNavigate={() => setOpen(false)} /><SealNote /></div>
          </div>
        </div>
      )}
    </>
  );
}
