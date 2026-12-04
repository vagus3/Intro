"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, PanelsTopLeft, SlidersHorizontal } from "lucide-react";
import { useCopy } from "./display-preferences";

const tabs = [
  {href:"/dashboard", ko:"내 자기소개서", en:"My résumé", icon:FileText},
  {href:"/apply-assist", ko:"채용 양식에 작성", en:"Fill an application", icon:PanelsTopLeft},
  {href:"/writing-preferences", ko:"작성 환경", en:"Editor settings", icon:SlidersHorizontal},
];
export function WritingTabs() {
  const path = usePathname();
  const t = useCopy();
  if (!tabs.some(tab => tab.href === path)) return null;
  return (
    <nav className="writing-tabs" aria-label={t("작업실 탭","Workspace tabs")}>
      {tabs.map(({href, ko, en, icon:Icon}) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
        <Icon size={16} aria-hidden="true" />{t(ko,en)}
      </Link>)}
    </nav>
  );
}
