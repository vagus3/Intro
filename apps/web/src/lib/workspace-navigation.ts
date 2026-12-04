import { BriefcaseBusiness, ClipboardPaste, FileText, House, Layers } from "lucide-react";

export const applicationLinks = [
  { href: "/job-sites", label: "채용 사이트", en: "Job sites", icon: BriefcaseBusiness },
  { href: "/overview", label: "지원 현황", en: "Overview", icon: House },
  { href: "/vault", label: "경험 보관함", en: "Experience library", icon: Layers },
  { href: "/applications", label: "지원서 목록", en: "Applications", icon: FileText },
  { href: "/postings/new", label: "공고 가져오기", en: "Import posting", icon: ClipboardPaste },
];
