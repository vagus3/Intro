import { BookOpen, ChevronDown, FileText, FolderOpen, Mail, NotebookPen, Pencil, Ruler, Settings } from "lucide-react";
import Link from "next/link";

import { LandingHeader } from "@/components/landing/header";
import { RuleDemo } from "@/components/landing/rule-demo";
import { WritingPreview } from "@/components/landing/writing-preview";
import { Wordmark } from "@/components/wordmark";
import "./landing.css";

const WORKSPACE = "/applications/hanbit-frontend";
const tools = [
  { href: "/vault", icon: FolderOpen, title: "경험 보관함", detail: "활동과 성과를 기록한 카드" },
  { href: "/postings/new", icon: FileText, title: "공고 가져오기", detail: "공고 본문에서 문항과 조건 찾기" },
  { href: WORKSPACE, icon: NotebookPen, title: "자소서 작성실", detail: "문항별 초안 편집과 복사" },
];

const CONTACT = "b01038674869@gmail.com";
const guide = [
  { title: "이력 원본 만들기", body: "이름, 학교, 회사와 직무를 적고 내가 한 일과 그 결과를 나눠 기록하세요. 다음 지원에서도 이 브라우저에 저장된 원본을 다시 쓸 수 있어요.", example: "내가 한 일 · 배차 화면에 가상 스크롤 적용", href: "/dashboard", link: "내 이력 작성하기" },
  { title: "지원할 양식 연결하기", body: "PC Chrome에서 채용 사이트에 로그인하고 지원서 작성 화면을 여세요. Intro와 지원서 탭에서 연결 확장 아이콘을 차례로 누르세요. 여러 공고를 연결할 수 있어요.", example: "경력형 · 회사명 / 담당 업무 / 주요 성과", href: "/apply-assist#connect", link: "양식 연결 방법 보기" },
  { title: "문항에 맞게 다듬기", body: "경력이 여러 칸이면 업무와 성과를 나누고, 프로젝트 경험을 묻는 한 칸이면 두 내용을 합쳐요. ‘성과 먼저’를 선택하거나 제안 문장을 직접 고쳐 보세요.", example: "프로젝트 경험 · 성과를 먼저 쓰고 해결 방법 덧붙이기", href: "/apply-assist#essay", link: "다른 양식으로 비교하기" },
  { title: "지원서에 자동 작성하기", body: "내 자기소개서에서 공고를 고르고 ‘빈칸 자동 작성’을 누르세요. 이름, 지원 동기, 경험과 성과가 맞는 칸에 들어가요. 기존 답변은 ‘문항별 검토·수정’에서 고치고 채용 사이트에서 확인 후 제출하세요.", example: "기존 답변 수정 · 학교명은 유지하고 프로젝트 경험만 교체", href: "/apply-assist#review", link: "자동 작성 체험하기" },
];

const questions = [
  { id: "supported", q: "어떤 채용 양식에서 사용할 수 있나요?", a: "PC Chrome 확장으로 이름·학교·회사·담당 업무처럼 이름표가 있는 일반 텍스트 입력칸을 연결할 수 있어요. 사이트별 전용 편집기, 파일 업로드, 다른 프레임 안의 양식은 직접 작성해야 해요. 아래 문의 메일로 지원이 필요한 양식을 알려주세요." },
  { id: "submit", q: "이미 지원서에 작성한 내용도 수정할 수 있나요?", a: "항목마다 기존 내용과 제안을 함께 보여줘요. 바꿀 항목만 선택해 반영하세요. 검토하는 동안 사이트에서 다시 고친 칸은 건너뛰어요." },
  { id: "security", q: "내 이력과 샘플 자소서는 어디에 저장되나요?", a: "작업실에서 작성한 원본과 시스템 설정은 이 브라우저에 남아요. 샘플 자소서 작성실의 편집 내용은 새로고침하면 초기화돼요." },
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
                <Link href="/dashboard" className="primary-action"><Pencil size={17} aria-hidden="true" />내 자기소개서 작성하기</Link>
                <a href="#guide" className="secondary-action">사용 방법 보기</a>
              </div>
            </div>
            <WritingPreview />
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

        <section className="guide-section wrap" id="guide" aria-labelledby="guide-title">
          <div className="section-copy"><BookOpen size={26} aria-hidden="true" /><h2 id="guide-title">내 이력이 지원서에<br />들어가기까지</h2>
            <p>처음이라면 경력형과 자소서형 예시로 먼저 해보세요. 같은 경험이 서로 다른 입력칸에 어떻게 들어가는지 확인할 수 있어요.</p></div>
          <ol className="guide-steps">{guide.map((step, i) => (
            <li key={step.title}><span className="step-index" aria-hidden="true">{i + 1}</span><div>
              <h3>{step.title}</h3><p>{step.body}</p><small>{step.example}</small>
              <Link href={step.href} className="guide-link">{step.link}</Link>
            </div></li>
          ))}</ol>
        </section>

        <section className="rule-section wrap" id="rules" aria-labelledby="rules-title">
          <div className="section-copy">
            <Ruler aria-hidden="true" size={28} strokeWidth={1.6} />
            <h2 id="rules-title">같은 글인데,<br />왜 글자수가 다를까요?</h2>
            <p>채용 사이트마다 줄바꿈과 한글을 세는 방식이 달라요. 예문에 줄바꿈을 하나 넣고 세 숫자를 비교해 보세요.</p>
          </div>
          <RuleDemo />
        </section>

        <section className="faq-section" id="faq" aria-labelledby="faq-title">
          <div className="wrap faq-layout">
            <div className="section-copy"><BookOpen aria-hidden="true" size={26} strokeWidth={1.6} /><h2 id="faq-title">자주 묻는 질문</h2></div>
            <div className="faq-list">{questions.map(({ id, q, a }) => (
              <details id={id} key={id}><summary>{q}<ChevronDown aria-hidden="true" size={18} /></summary>
                <p>{a}{id === "security" && <> <Link href="/settings/security">보안 센터 보기</Link></>}</p>
              </details>
            ))}</div>
          </div>
        </section>
      </main>

      <footer className="landing-footer wrap">
        <div><Link href="/" aria-label="intro 첫 화면"><Wordmark size={20} /></Link><p>이력서 · 자기소개서 작성 도구</p></div>
        <nav aria-label="푸터 메뉴">
          <a href="#guide">사용 가이드</a><a href="#rules">글자수 체험</a><a href="#faq">자주 묻는 질문</a>
          <Link href="/settings/system"><Settings size={15} aria-hidden="true" />시스템 설정</Link>
        </nav>
        <address><small>서비스 문의 및 지원 양식 제안</small><a href={"mailto:" + CONTACT}><Mail size={16} aria-hidden="true" />{CONTACT}</a></address>
      </footer>
    </div>
  );
}
