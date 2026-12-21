import { EyeOff, House, KeyRound, Layers, LockKeyhole, NotebookPen, Paperclip, Pencil, PanelsTopLeft, Ruler } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { FeatureIndex } from "@/components/landing/feature-index";
import { FeatureShowcase } from "@/components/landing/feature-showcase";
import { LandingFooter } from "@/components/landing/footer";
import { LanguageShowcase } from "@/components/landing/language-showcase";
import { LandingHeader } from "@/components/landing/header";
import { LandingHero } from "@/components/landing/hero";
import { MatchDemo } from "@/components/landing/match-demo";
import { RuleDemo } from "@/components/landing/rule-demo";
import { SiteList } from "@/components/landing/site-list";
import { AiMark } from "@/components/ui";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./landing.css";
import "./landing-features.css";
import "./landing-hero.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

// 검색 결과에 앱 정보를 보여 주기 위한 구조화 데이터(JSON-LD)
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: SITE_NAME, inLanguage: "ko-KR" },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: "ko-KR",
      offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="landing">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <a className="skip-link" href="#main">본문으로 이동</a>
      <LandingHeader />

      <main id="main">
        <LandingHero />

        <FeatureIndex />

        {/* 실제 화면 영상 넷은 고정 무대 하나로: 넓은 화면에서는 설명만 스크롤되고 예시 화면은 제자리에서 단계마다 바뀐다 */}
        <div className="feature-band showcase-band" data-tone="desk">
          <FeatureShowcase steps={[
            {
              id: "resume", label: "이력서",
              copy: <>
                <NotebookPen size={28} strokeWidth={1.6} aria-hidden="true" />
                <h2 id="resume-title">지원서마다 다시 쓰던 칸을<br />한 곳에 모아요</h2>
                <p>이름·연락처·주소 같은 인적 사항, 학력, 경력과 프로젝트, 자기소개서와 지원 동기를 한 화면에 정리해요. 경력마다 담당 업무와 주요 성과를 나눠 적어 두면, 지원서 칸에 맞게 나눠 넣거나 한 문항으로 합쳐 써요.</p>
                <ul className="feature-points">
                  <li><strong>자동 저장</strong><span>로그인하지 않으면 이 브라우저에, 로그인하면 계정에 암호화해 저장해요.</span></li>
                  <li><strong>첨부 파일</strong><span>경험마다 붙인 파일은 서버로 보내지 않고 이 브라우저에만 둬요.</span></li>
                </ul>
                <div className="feature-links"><Link href="/dashboard">내 이력서 열기</Link></div>
              </>,
              video: {
                src: "/media/resume-write.mp4", poster: "/media/resume-write.webp", width: 1200, height: 800,
                name: "이력서 작성 영상", caption: "경력의 담당 업무와 주요 성과를 나눠 적으면 입력하는 대로 저장돼요.",
                description: "영상 내용: 처음 화면에 이력서 작성 항목 목록과 ‘브라우저에 자동 저장’ 표시가 보입니다. ‘경력’을 눌러 가온물류 프론트엔드 인턴 경력으로 이동한 뒤, 담당 업무에 ‘배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.’, 주요 성과에 ‘첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.’를 입력합니다.",
                tab: <><NotebookPen size={15} aria-hidden="true" />내 이력서</>,
              },
              phone: {
                src: "/media/resume-write-phone.mp4", poster: "/media/resume-write-phone.webp", width: 600, height: 1200,
                name: "이력서 작성 영상(휴대폰)", caption: "휴대폰에서도 담당 업무와 주요 성과를 적으면 바로 저장돼요.",
                description: "영상 내용(휴대폰 화면): 내 이력서의 작성 항목에서 ‘경력’을 눌러 가온물류 프론트엔드 인턴 경력으로 이동한 뒤, 담당 업무에 ‘배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.’, 주요 성과에 ‘첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.’를 입력합니다.",
              },
            },
            {
              id: "autofill", label: "자동 작성",
              copy: <>
                <PanelsTopLeft size={28} strokeWidth={1.6} aria-hidden="true" />
                <h2 id="autofill-title">지원서의 빈칸은<br />이력서로 채워요</h2>
                <p>PC Chrome에 연결 확장을 설치하고, 로그인한 지원서 탭을 Intro와 연결하세요. 이름·학교·회사·담당 업무처럼 이름표가 있는 빈칸을 이력서 내용으로 채워요. 확장을 설치하기 전에는 예시 양식으로 먼저 해 볼 수 있어요.</p>
                <ul className="feature-points">
                  <li><strong>빈칸만</strong><span>이미 쓴 답은 건드리지 않아요. 바꿀 답은 문항별 검토에서 직접 골라요.</span></li>
                  <li><strong>제출은 직접</strong><span>채용 사이트 비밀번호는 받지 않아요. 결과를 확인하고 제출 버튼은 직접 눌러요.</span></li>
                </ul>
                <SiteList />
                <div className="feature-links"><Link href="/apply-assist">예시 양식으로 해 보기</Link><Link href="/job-sites">채용 사이트 보기</Link></div>
              </>,
              video: {
                src: "/media/form-autofill.mp4", poster: "/media/form-autofill.webp", width: 1200, height: 800,
                name: "자동 작성 영상", caption: "동의하면 경력형 예시 지원서의 빈칸이 이력서 내용으로 채워져요.",
                description: "영상 내용: 채용 양식에 작성 화면에서 대상 양식으로 ‘경력형 예시’를 고르면 빈 지원서가 열립니다. ‘빈칸 자동 작성’을 누르면 빈칸만 채우고 최종 제출은 직접 한다는 확인 창이 나오고, ‘동의하고 자동 작성’을 누르면 성명, 휴대폰 번호, 생년월일, 주소, 회사명, 담당 업무, 주요 성과 칸이 채워집니다.",
                tab: <><PanelsTopLeft size={15} aria-hidden="true" />채용 양식에 작성</>,
              },
              phone: {
                src: "/media/form-autofill-phone.mp4", poster: "/media/form-autofill-phone.webp", width: 600, height: 1200,
                name: "자동 작성 영상(휴대폰)", caption: "휴대폰에서는 예시 양식으로 미리 볼 수 있어요. 채용 사이트 지원서는 PC Chrome에서 채워요.",
                description: "영상 내용(휴대폰 화면): 채용 양식에 작성 화면에서 ‘경력형 예시’를 고르고 ‘빈칸 자동 작성’과 ‘동의하고 자동 작성’을 누르면, 경력 중심 지원서의 성명, 휴대폰 번호, 생년월일, 주소, 회사명, 담당 업무, 주요 성과 칸이 채워집니다.",
              },
            },
            {
              id: "japan", label: "해외 지원",
              copy: <LanguageShowcase />,
              video: {
                src: "/media/japan-es.mp4", poster: "/media/japan-es.webp", width: 1200, height: 800,
                name: "일본 ES 자동 작성 영상", caption: "일본 ES 예시에는 일본어판 내용이 들어가요.",
                description: "영상 내용: 일본 ES 예시를 연 화면에서 일본어판 16개 항목으로 작성한다는 안내를 확인하고 ‘빈칸 자동 작성’과 ‘동의하고 자동 작성’을 누릅니다. 이름과 이름 읽기 칸이 성과 이름으로 나뉘어 채워지고, 학교 이름과 자기 PR, 지원 동기 칸에 일본어판 내용이 들어갑니다.",
                tab: <><PanelsTopLeft size={15} aria-hidden="true" />채용 양식에 작성</>,
              },
              phone: {
                src: "/media/japan-es-phone.mp4", poster: "/media/japan-es-phone.webp", width: 600, height: 1200,
                name: "일본 ES 자동 작성 영상(휴대폰)", caption: "휴대폰에서도 일본 ES 예시에 일본어판 내용이 들어가는 걸 볼 수 있어요.",
                description: "영상 내용(휴대폰 화면): 일본 ES 예시에서 ‘빈칸 자동 작성’과 ‘동의하고 자동 작성’을 누르면 이름과 이름 읽기 칸이 성과 이름으로 나뉘어 채워지고, 학교 이름과 자기 PR, 학창 시절에 힘쓴 일, 지원 동기 칸에 일본어판 내용이 들어갑니다.",
              },
            },
            {
              id: "overview", label: "지원 현황",
              copy: <>
                <House size={28} strokeWidth={1.6} aria-hidden="true" />
                <h2 id="overview-title">마감 전에<br />덜 쓴 곳을 찾아요</h2>
                <p>지원 현황은 마감이 가까운 순서로 지원서를 보여 줘요. 공고마다 비어 있는 답, 넘친 분량, 사이트가 받지 않는 글자, 지우지 않은 ○○ 같은 표시를 AI 없이 찾아요.</p>
                <ul className="feature-points">
                  <li><strong><AiMark /> AI 피드백</strong><span>로그인하면 답변 하나씩 잘한 점과 고칠 점을 받아 볼 수 있어요. 피드백은 저장하지 않아요.</span></li>
                  <li><strong>작성실</strong><span>덜 쓴 문항은 원고지 칸으로 분량을 보며 바로 고쳐 써요.</span></li>
                </ul>
                <div className="feature-links"><Link href="/overview">지원 현황 열기</Link></div>
              </>,
              video: {
                src: "/media/overview-check.mp4", poster: "/media/overview-check.webp", width: 1200, height: 800,
                name: "지원 현황 점검 영상", caption: "한빛테크 지원서에서 비어 있는 문항과 넘친 문항을 찾았어요.",
                description: "영상 내용: 지원 현황 화면에 마감이 가까운 순서로 지원서가 있습니다. 한빛테크 지원서의 ‘문항 점검 · AI 피드백’을 펼치면 덜 쓴 부분으로 ‘문항 2 가장 어려웠던 기술 문제: 아직 비어 있어요’와 ‘문항 3 협업 중 의견 충돌 해결: 3자 초과’가 나오고, 아래에 문항마다 ‘AI 피드백 받기’ 버튼이 있습니다.",
                tab: <><House size={15} aria-hidden="true" />지원 현황</>,
              },
              phone: {
                src: "/media/overview-check-phone.mp4", poster: "/media/overview-check-phone.webp", width: 600, height: 1200,
                name: "지원 현황 점검 영상(휴대폰)", caption: "휴대폰에서는 지원서가 카드로 쌓이고, 덜 쓴 문항을 바로 확인해요.",
                description: "영상 내용(휴대폰 화면): 지원 현황에 마감이 가까운 순서로 지원서 카드가 쌓여 있습니다. 한빛테크 카드의 ‘문항 점검 · AI 피드백’을 펼치면 ‘문항 2 가장 어려웠던 기술 문제: 아직 비어 있어요’와 ‘문항 3 협업 중 의견 충돌 해결: 3자 초과’가 나오고, 문항마다 ‘AI 피드백 받기’ 버튼이 있습니다.",
              },
            },
          ]} />
        </div>

        {/* 로그인 없이 직접 해 보는 체험 둘은 입력이 있어 고정하지 않고 보통 섹션으로 둔다 */}
        <div className="feature-band">
          <section className="feature wrap" id="vault" data-media="left" aria-labelledby="vault-title">
            <div className="section-copy feature-copy">
              <Layers size={28} strokeWidth={1.6} aria-hidden="true" />
              <h2 id="vault-title">공고마다 맞는 경험을<br />골라 비교해요</h2>
              <p>기술 스택, 성격·강점, 동아리·수상 같은 활동을 경험 보관함에 모아 두세요. 공고를 고르고 항목을 선택하면 필수·우대 기술과 인재상 가운데 무엇을 채웠고 무엇이 비었는지 바로 보여 줘요.</p>
              <ul className="feature-points">
                <li><strong>공고별 이력서</strong><span>기본 이력서는 그대로 두고, 공고마다 넣을 항목과 순서, 문구를 따로 저장해요.</span></li>
                <li><strong><AiMark /> AI 추천</strong><span>로그인하면 고른 항목을 어느 문항에 어떻게 쓸지 추천받아요. 추천은 참고용이에요.</span></li>
              </ul>
              <div className="feature-links"><Link href="/vault">경험 보관함 열기</Link></div>
            </div>
            <MatchDemo />
          </section>
        </div>

        <div className="feature-band" data-tone="desk">
          <section className="feature wrap" id="rules" aria-labelledby="rules-title">
            <div className="section-copy feature-copy">
              <Ruler aria-hidden="true" size={28} strokeWidth={1.6} />
              <h2 id="rules-title">같은 글인데,<br />왜 글자수가 다를까요?</h2>
              <p>채용 사이트마다 줄바꿈과 한글을 세는 방식이 달라요. 예문에 줄바꿈을 하나 넣고 세 숫자를 비교해 보세요.</p>
              <ul className="feature-points">
                <li><strong>공고마다 다른 규칙</strong><span>작성실과 지원 현황은 공고에 맞는 규칙으로 글자수를 세요.</span></li>
              </ul>
              <div className="feature-links"><Link href="/postings/new">사이트 규칙 맞춰 보기</Link></div>
            </div>
            <RuleDemo />
          </section>
        </div>

        <section className="closing wrap" id="start" aria-labelledby="start-title">
          <div>
            <h2 id="start-title">이력서 한 장으로 시작해요</h2>
            <p>회원가입 없이 바로 써 볼 수 있어요. 로그인하면 다른 기기에서도 이어 쓰고, AI 피드백·추천·일본어 변환을 쓸 수 있어요.</p>
          </div>
          <div className="hero-actions">
            <Link href="/dashboard" className="primary-action"><Pencil size={17} aria-hidden="true" />내 이력서 작성하기</Link>
            <Link href="/guide" className="secondary-action">사용 방법 보기</Link>
          </div>
          {/* 보호 방식은 시작 버튼 아래 한 줄로만. 자세한 내용은 푸터의 개인정보처리방침에 있다. */}
          <ul className="closing-trust" aria-label="내 이력은 나만 열 수 있게">
            <li><LockKeyhole size={16} strokeWidth={1.8} aria-hidden="true" />로그인하면 회원별 키로 암호화</li>
            <li><KeyRound size={16} strokeWidth={1.8} aria-hidden="true" />채용 사이트 비밀번호는 받지 않아요</li>
            <li><EyeOff size={16} strokeWidth={1.8} aria-hidden="true" />AI에는 이름·연락처를 가려서 보내요</li>
            <li><Paperclip size={16} strokeWidth={1.8} aria-hidden="true" />첨부 파일은 이 브라우저에만</li>
          </ul>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
