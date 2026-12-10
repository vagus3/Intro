import { House, Languages, Layers, NotebookPen, PanelsTopLeft, Ruler, type LucideIcon } from "lucide-react";

const items: { href: string; icon: LucideIcon; title: string; detail: string }[] = [
  { href: "#resume", icon: NotebookPen, title: "이력서", detail: "한 번 써 두는 원본" },
  { href: "#autofill", icon: PanelsTopLeft, title: "지원서 자동 작성", detail: "빈칸을 이력서로 채우기" },
  { href: "#japan", icon: Languages, title: "해외 지원", detail: "일본어판·영문판과 이름 표기" },
  { href: "#vault", icon: Layers, title: "경험 보관함", detail: "공고에 맞는 경험 고르기" },
  { href: "#overview", icon: House, title: "지원 현황", detail: "마감 전 덜 쓴 곳 찾기" },
  { href: "#rules", icon: Ruler, title: "글자수 규칙", detail: "사이트마다 다른 계산 비교" },
];

export function FeatureIndex() {
  return (
    <>
      <nav className="feature-index wrap" aria-label="기능 바로가기">
        <ul>
          {items.map(({ href, icon: Icon, title, detail }) => (
            <li key={href}>
              <a href={href}>
                <span className="tool-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
                <span><strong>{title}</strong><small>{detail}</small></span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p className="media-note wrap">아래 영상은 실제 Intro 화면을 녹화했어요. 화면 속 사람과 회사는 모두 가상이에요.</p>
    </>
  );
}
