import { EyeOff, House, KeyRound, Languages, Layers, LockKeyhole, Mail, NotebookPen, Paperclip, Pencil, PanelsTopLeft, Ruler, Settings } from "lucide-react";
import Link from "next/link";

import { FeatureIndex } from "@/components/landing/feature-index";
import { FeatureVideo } from "@/components/landing/feature-video";
import { KanaDemo } from "@/components/landing/kana-demo";
import { LandingHeader } from "@/components/landing/header";
import { MatchDemo } from "@/components/landing/match-demo";
import { RuleDemo } from "@/components/landing/rule-demo";
import { SiteList } from "@/components/landing/site-list";
import { AiMark } from "@/components/ui";
import { Wordmark } from "@/components/wordmark";
import { SUPPORT_EMAIL } from "@/lib/help-mail";
import "./landing.css";
import "./landing-features.css";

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

        <FeatureIndex />

        <div className="feature-band" data-tone="desk">
          <section className="feature wrap" id="resume" aria-labelledby="resume-title">
            <div className="section-copy feature-copy">
              <NotebookPen size={28} strokeWidth={1.6} aria-hidden="true" />
              <h2 id="resume-title">지원서마다 다시 쓰던 칸을<br />한 곳에 모아요</h2>
              <p>이름·연락처·주소 같은 인적 사항, 학력, 경력과 프로젝트, 자기소개서와 지원 동기를 한 화면에 정리해요. 경력마다 담당 업무와 주요 성과를 나눠 적어 두면, 지원서 칸에 맞게 나눠 넣거나 한 문항으로 합쳐 써요.</p>
              <ul className="feature-points">
                <li><strong>자동 저장</strong><span>로그인하지 않으면 이 브라우저에, 로그인하면 계정에 암호화해 저장해요.</span></li>
                <li><strong>첨부 파일</strong><span>경험마다 붙인 파일은 서버로 보내지 않고 이 브라우저에만 둬요.</span></li>
              </ul>
              <div className="feature-links"><Link href="/dashboard">내 이력서 열기</Link></div>
            </div>
            <FeatureVideo src="/media/resume-write.mp4" poster="/media/resume-write.webp" width={1200} height={800}
              name="이력서 작성 영상" caption="경력의 담당 업무와 주요 성과를 나눠 적으면 입력하는 대로 저장돼요."
              description="영상 내용: 처음 화면에 이력서 작성 항목 목록과 ‘브라우저에 자동 저장’ 표시가 보입니다. ‘경력’을 눌러 가온물류 프론트엔드 인턴 경력으로 이동한 뒤, 담당 업무에 ‘배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.’, 주요 성과에 ‘첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.’를 입력합니다."
              tab={<><NotebookPen size={15} aria-hidden="true" />내 이력서</>} />
          </section>
        </div>

        <div className="feature-band">
          <section className="feature wrap" id="autofill" data-media="left" aria-labelledby="autofill-title">
            <div className="section-copy feature-copy">
              <PanelsTopLeft size={28} strokeWidth={1.6} aria-hidden="true" />
              <h2 id="autofill-title">지원서의 빈칸은<br />이력서로 채워요</h2>
              <p>PC Chrome에 연결 확장을 설치하고, 로그인한 지원서 탭을 Intro와 연결하세요. 이름·학교·회사·담당 업무처럼 이름표가 있는 빈칸을 이력서 내용으로 채워요. 확장을 설치하기 전에는 예시 양식으로 먼저 해 볼 수 있어요.</p>
              <ul className="feature-points">
                <li><strong>빈칸만</strong><span>이미 쓴 답은 건드리지 않아요. 바꿀 답은 문항별 검토에서 직접 골라요.</span></li>
                <li><strong>제출은 직접</strong><span>채용 사이트 비밀번호는 받지 않아요. 결과를 확인하고 제출 버튼은 직접 눌러요.</span></li>
              </ul>
              <SiteList />
              <div className="feature-links"><Link href="/apply-assist">예시 양식으로 해 보기</Link><Link href="/job-sites">채용 사이트 보기</Link></div>
            </div>
            <FeatureVideo src="/media/form-autofill.mp4" poster="/media/form-autofill.webp" width={1200} height={800}
              name="자동 작성 영상" caption="동의하면 경력형 예시 지원서의 빈칸이 이력서 내용으로 채워져요."
              description="영상 내용: 채용 양식에 작성 화면에서 대상 양식으로 ‘경력형 예시’를 고르면 빈 지원서가 열립니다. ‘빈칸 자동 작성’을 누르면 빈칸만 채우고 최종 제출은 직접 한다는 확인 창이 나오고, ‘동의하고 자동 작성’을 누르면 성명, 휴대폰 번호, 생년월일, 주소, 회사명, 담당 업무, 주요 성과 칸이 채워집니다."
              tab={<><PanelsTopLeft size={15} aria-hidden="true" />채용 양식에 작성</>} />
          </section>
        </div>

        <div className="feature-band" data-tone="desk">
          <section className="feature wrap" id="japan" aria-labelledby="japan-title">
            <div className="section-copy feature-copy">
              <Languages size={28} strokeWidth={1.6} aria-hidden="true" />
              <h2 id="japan-title">일본 공고에는<br />일본어판으로</h2>
              <p>한국어 이력서 옆에 일본어판을 따로 두고, 일본 채용 사이트에는 일본어판으로 작성해요. 일본어판은 직접 고치거나 로그인한 뒤 AI로 옮길 수 있어요. 한국어 원문을 고치면 다시 옮겨야 할 항목을 알려 줘요.</p>
              <ul className="feature-points">
                <li><strong>일본식 입력칸</strong><span><span lang="ja">氏名·フリガナ</span>는 성과 이름 칸에 나눠 넣고, <span lang="ja">自己PR·志望動機</span> 칸을 찾아 채워요.</span></li>
                <li><strong>글자 수 제한</strong><span><span lang="ja">「400字以内」</span> 같은 제한을 읽고, 넘치는 문장 앞에서 멈춰요.</span></li>
              </ul>
              <KanaDemo />
              <div className="feature-links"><Link href="/dashboard?view=ja">일본어판 열기</Link></div>
            </div>
            <FeatureVideo src="/media/japan-es.mp4" poster="/media/japan-es.webp" width={1200} height={800}
              name="일본 ES 자동 작성 영상" caption="일본 ES 예시에는 일본어판 내용이 들어가요."
              description="영상 내용: 일본 ES 예시를 연 화면에서 일본어판 16개 항목으로 작성한다는 안내를 확인하고 ‘빈칸 자동 작성’과 ‘동의하고 자동 작성’을 누릅니다. 이름과 이름 읽기 칸이 성과 이름으로 나뉘어 채워지고, 학교 이름과 자기 PR, 지원 동기 칸에 일본어판 내용이 들어갑니다."
              tab={<><PanelsTopLeft size={15} aria-hidden="true" />채용 양식에 작성</>} />
          </section>
        </div>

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
          <section className="feature wrap" id="overview" aria-labelledby="overview-title">
            <div className="section-copy feature-copy">
              <House size={28} strokeWidth={1.6} aria-hidden="true" />
              <h2 id="overview-title">마감 전에<br />덜 쓴 곳을 찾아요</h2>
              <p>지원 현황은 마감이 가까운 순서로 지원서를 보여 줘요. 공고마다 비어 있는 답, 넘친 분량, 사이트가 받지 않는 글자, 지우지 않은 ○○ 같은 표시를 AI 없이 찾아요.</p>
              <ul className="feature-points">
                <li><strong><AiMark /> AI 피드백</strong><span>로그인하면 답변 하나씩 잘한 점과 고칠 점을 받아 볼 수 있어요. 피드백은 저장하지 않아요.</span></li>
                <li><strong>작성실</strong><span>덜 쓴 문항은 원고지 칸으로 분량을 보며 바로 고쳐 써요.</span></li>
              </ul>
              <div className="feature-links"><Link href="/overview">지원 현황 열기</Link></div>
            </div>
            <FeatureVideo src="/media/overview-check.mp4" poster="/media/overview-check.webp" width={1200} height={800}
              name="지원 현황 점검 영상" caption="한빛테크 지원서에서 비어 있는 문항과 넘친 문항을 찾았어요."
              description="영상 내용: 지원 현황 화면에 마감이 가까운 순서로 지원서가 있습니다. 한빛테크 지원서의 ‘문항 점검 · AI 피드백’을 펼치면 덜 쓴 부분으로 ‘문항 2 가장 어려웠던 기술 문제: 아직 비어 있어요’와 ‘문항 3 협업 중 의견 충돌 해결: 3자 초과’가 나오고, 아래에 문항마다 ‘AI 피드백 받기’ 버튼이 있습니다."
              tab={<><House size={15} aria-hidden="true" />지원 현황</>} />
          </section>
        </div>

        <div className="feature-band">
          <section className="feature wrap" id="rules" data-media="left" aria-labelledby="rules-title">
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

        <div className="privacy-band">
          <section className="privacy wrap" id="privacy" aria-labelledby="privacy-title">
            <h2 id="privacy-title">내 이력은 나만 열 수 있게</h2>
            <ul>
              <li><LockKeyhole size={22} strokeWidth={1.7} aria-hidden="true" /><h3>회원마다 다른 키로 암호화</h3><p>로그인하면 이력서와 보관함을 계정에 암호화해 저장하고, 운영자 화면에도 내용이 나오지 않아요.</p></li>
              <li><KeyRound size={22} strokeWidth={1.7} aria-hidden="true" /><h3>채용 사이트 비밀번호는 받지 않아요</h3><p>자동 작성은 내가 로그인한 Chrome 탭에서만 하고, 제출은 직접 해요.</p></li>
              <li><EyeOff size={22} strokeWidth={1.7} aria-hidden="true" /><h3>AI에는 가린 채로</h3><p>AI 기능을 쓸 때 이름·이메일·전화번호는 가린 채 보내고, 보낸 글은 서버 기록에 남기지 않아요.</p></li>
              <li><Paperclip size={22} strokeWidth={1.7} aria-hidden="true" /><h3>첨부 파일은 이 브라우저에만</h3><p>경험에 붙인 파일은 로그인해도 서버로 보내지 않아요.</p></li>
            </ul>
            <Link href="/settings/privacy" className="privacy-link">개인정보처리방침 보기</Link>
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
