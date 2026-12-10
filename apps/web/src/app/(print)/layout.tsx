/** 인쇄용 화면(이력서 PDF): 앱의 사이드바·탭 없이 문서만 둔다. */
export default function PrintLayout({ children }: LayoutProps<"/">) {
  return <main id="main" className="min-h-dvh">{children}</main>;
}
