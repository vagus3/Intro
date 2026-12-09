"use client";

import clsx from "clsx";
import { BookOpen, ChevronDown, Gauge, LifeBuoy, LogIn, NotebookPen, Menu, Settings, ShieldCheck, SlidersHorizontal, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";

import { useCopy } from "./display-preferences";
import { PlanBadge } from "./billing/billing-settings";
import { usePlan } from "./billing/plan-cards";
import { Wordmark } from "@/components/wordmark";
import { applicationLinks } from "@/lib/workspace-navigation";

type NavItem = { href: string; label: string; en: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "이력서", en:"Résumé", icon: NotebookPen },
  ...applicationLinks,
  { href: "/settings/billing", label: "구독·사용량", en:"Plan & usage", icon: Gauge },
];

/** '설정'을 누르면 아래로 펼쳐지는 메뉴. */
const SETTINGS: NavItem[] = [
  { href: "/settings/security", label: "보안 센터", en:"Security", icon: ShieldCheck },
  { href: "/settings/system", label: "시스템 설정", en:"System settings", icon: SlidersHorizontal },
  { href: "/guide", label: "사용 가이드", en:"User guide", icon: BookOpen },
  { href: "/help", label: "고객센터", en: "Help center", icon: LifeBuoy },
];

function isActive(pathname: string, href: string) {
  // 지원서 목록을 지원 현황에 합쳐 작성실에서는 지원 현황을 표시
  return pathname === href || pathname.startsWith(href + "/") || (href === "/dashboard" && ["/apply-assist","/writing-preferences"].includes(pathname)) || (href === "/overview" && pathname.startsWith("/applications/"));
}

function NavLink({ item, active, nested = false, onNavigate }: { item: NavItem; active: boolean; nested?: boolean; onNavigate?: () => void }) {
  const t = useCopy();
  const { href, label, en, icon: Icon } = item;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex items-center gap-3 rounded-control px-3 transition-colors",
        nested ? "h-9 text-[0.875rem]" : "h-10 text-[0.9375rem]",
        active ? "bg-accent-wash font-semibold text-accent" : "text-ink-soft hover:bg-desk hover:text-accent",
      )}
    >
      <Icon size={nested ? 16 : 18} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
      {t(label,en)}
    </Link>
  );
}

/**
 * 설정 묶음. 지금 페이지가 이 안에 있으면 펼친 채로 시작하고, 아니면 접어 둔다.
 * 직접 펼치거나 접은 상태는 지금 주소에서만 지키고, 다른 페이지로 가면 다시 위 규칙을 따른다.
 */
function SettingsGroup({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useCopy();
  const panelId = useId();
  const inside = SETTINGS.some((item) => isActive(pathname, item.href));
  const [state, setState] = useState({ path: pathname, open: inside });
  if (state.path !== pathname) setState({ path: pathname, open: inside });
  const open = state.path === pathname ? state.open : inside;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setState({ path: pathname, open: !open })}
        className={clsx(
          "flex h-10 w-full items-center gap-3 rounded-control px-3 text-[0.9375rem] transition-colors hover:bg-desk hover:text-accent",
          inside ? "font-semibold text-ink" : "text-ink-soft",
        )}
      >
        <Settings size={18} strokeWidth={inside ? 2.2 : 1.8} aria-hidden="true" />
        <span className="flex-1 text-left">{t("설정","Settings")}</span>
        <ChevronDown size={16} aria-hidden="true" className={clsx("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {/* 펼칠 때는 바로 보이고, 접힐 때는 높이를 줄인 뒤 숨겨서 접힌 메뉴에는 탭 키가 들어가지 않는다. */}
      <div
        id={panelId}
        inert={!open}
        className={clsx(
          "grid duration-200 ease-out motion-reduce:transition-none",
          open ? "visible grid-rows-[1fr] transition-[grid-template-rows]" : "invisible grid-rows-[0fr] transition-[grid-template-rows,visibility]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <ul className="mt-0.5 ml-[1.3rem] flex flex-col gap-0.5 border-l border-rule pl-2">
            {SETTINGS.map((item) => (
              <li key={item.href}><NavLink item={item} nested active={isActive(pathname, item.href)} onNavigate={onNavigate} /></li>
            ))}
          </ul>
        </div>
      </div>
    </li>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((item) => (
        <li key={item.href}><NavLink item={item} active={isActive(pathname, item.href)} onNavigate={onNavigate} /></li>
      ))}
      <SettingsGroup onNavigate={onNavigate} />
    </ul>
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
        <nav aria-label={t("주 메뉴","Main menu")} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <NavList />
        </nav>
        <AccountLink />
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
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-8 overflow-y-auto bg-sheet px-4 py-5 shadow-xl">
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
            <AccountLink onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
