import { FileText, FolderOpen, Mail, NotebookPen, Pencil, Ruler, Settings } from "lucide-react";
import Link from "next/link";

import { LandingHeader } from "@/components/landing/header";
import { RuleDemo } from "@/components/landing/rule-demo";
import { FeatureVideo } from "@/components/landing/feature-video";
import { Wordmark } from "@/components/wordmark";
import { SUPPORT_EMAIL } from "@/lib/help-mail";
import "./landing.css";

const WORKSPACE = "/applications/hanbit-frontend";
const tools = [
  { href: "/vault", icon: FolderOpen, title: "경험 보관함", detail: "기술 스택·강점·활동을 모아 공고별로 골라 쓰기" },
  { href: "/postings/new", icon: FileText, title: "공고 가져오기", detail: "공고 본문에서 문항과 조건 찾기" },
  { href: WORKSPACE, icon: NotebookPen, title: "자소서 작성실", detail: "문항별 초안 편집과 복사" },
];

export default function LandingPage() {
  return (
    <div className="landing">
      <a className="skip-link" href="#main">본문으로 이동</a>
      <LandingHeader />

      <main id="main">
        <div className="hero-wrap">
          <section className="landing-hero wrap" aria-labelledby="hero-title">
            <div className="hero-copy">
              <p className="product-label"><span className="label-rule" aria-hidden="true" /> 이력서 · 자기소개서 작성 도구</p>
              <h1 id="hero-title">한 번 쓴 내 이력,<br /><em>지원 양식에 맞게.</em></h1>
              <p className="hero-intro">이력서는 Intro에 한 번 작성하세요. 로그인한 채용 지원서를 연결하면 버튼 한 번으로 내 경험과 지원 동기를 각 문항에 채워요.</p>
              <div className="hero-actions">
                <Link href="/dashboard" className="primary-action"><Pencil size={17} aria-hidden="true" />내 이력서 작성하기</Link>
                <Link href="/guide" className="secondary-action">사용 방법 보기</Link>
              </div>
            </div>
            <FeatureVideo id="how" className="workflow-video" priority src="/media/resume-workflow.mp4" poster="/media/resume-workflow.webp" width={960} height={640}
              name="작성 과정 영상" caption="같은 경험이 경력형의 두 입력칸과 자소서형의 한 문항에 들어가는 과정"
              description="영상 내용: 원본에 적어 둔 인턴 경험이 경력형 양식에서는 담당 업무와 주요 성과 두 칸에 나뉘어 들어가고, 문항형 양식에서는 한 문항의 답으로 합쳐지는 과정을 보여 줍니다." />
          </section>
        </div>

        <nav className="tool-shelf wrap" aria-label="작업별 바로가기">
          {tools.map(({ href, icon: Icon, title, detail }) => (
            <Link key={href} href={href}>
              <span className="tool-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
              <span><strong>{title}</strong><small>{detail}</small></span>
            </Link>
          ))}
        </nav>

        <section className="rule-section wrap" id="rules" aria-labelledby="rules-title">
          <div className="section-copy">
            <Ruler aria-hidden="true" size={28} strokeWidth={1.6} />
            <h2 id="rules-title">같은 글인데,<br />왜 글자수가 다를까요?</h2>
            <p>채용 사이트마다 줄바꿈과 한글을 세는 방식이 달라요. 예문에 줄바꿈을 하나 넣고 세 숫자를 비교해 보세요.</p>
          </div>
          <RuleDemo />
        </section>
      </main>

      <footer className="landing-footer wrap">
        <div><Link href="/" aria-label="intro 첫 화면"><Wordmark size={20} /></Link><p>이력서 · 자기소개서 작성 도구</p></div>
        <nav aria-label="푸터 메뉴">
          <Link href="/guide">사용 가이드</Link><a href="#rules">글자수 체험</a><Link href="/help">고객센터</Link>
          <Link href="/settings/system"><Settings size={15} aria-hidden="true" />시스템 설정</Link>
        </nav>
        <address><small>서비스 문의 및 지원 양식 제안</small><a href={"mailto:" + SUPPORT_EMAIL}><Mail size={16} aria-hidden="true" />{SUPPORT_EMAIL}</a></address>
      </footer>
    </div>
  );
}
