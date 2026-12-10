// 고객센터 FAQ 데이터. 배열 순서가 화면 순서입니다. 답의 사실은 코드 동작과 맞춰 둡니다(바뀌면 함께 고칩니다).
// Copy는 [한국어, English] 순서입니다.

export type Lang = "ko" | "en";
export type Copy = readonly [string, string];

export type FaqCategoryId = "start" | "resume" | "autofill" | "japan" | "ai" | "library" | "account";

export type FaqEntry = {
  id: string;
  category: FaqCategoryId;
  q: Copy;
  a: Copy;
  keywords?: readonly string[];
  links?: readonly { href: string; label: Copy }[];
};

export function pick(copy: Copy, lang: Lang): string {
  return lang === "en" ? copy[1] : copy[0];
}

export const FAQ_CATEGORIES: readonly { id: FaqCategoryId; label: Copy }[] = [
  { id: "start", label: ["시작하기", "Getting started"] },
  { id: "resume", label: ["이력서·저장", "Résumé & saving"] },
  { id: "autofill", label: ["채용 사이트 자동 작성", "Filling job sites"] },
  { id: "japan", label: ["해외 채용", "Applying abroad"] },
  { id: "ai", label: ["지원 현황·AI", "Overview & AI"] },
  { id: "library", label: ["경험 보관함", "Experience library"] },
  { id: "account", label: ["계정·보안·탈퇴", "Account & security"] },
];

export const FAQ: readonly FaqEntry[] = [
  // 시작하기
  {
    id: "what",
    category: "start",
    q: ["intro는 어떤 서비스인가요?", "What is intro?"],
    a: [
      "이력서를 한 번 정리해 두면, PC Chrome 연결 확장으로 연결한 채용 사이트 지원서의 빈칸에 맞는 내용을 채워 주는 작성 도구예요. 일본·영어 지원용 일본어판·영문판, 경험 보관함, 사이트별 글자수 확인도 함께 쓸 수 있어요. 제출은 항상 채용 사이트에서 직접 해요.",
      "intro is a writing tool: organize your résumé once, and the Chrome extension on your PC fills the empty fields of applications on job sites you've connected. You also get Japanese and English versions of your résumé, an experience library and per-site character counts. You always submit on the job site yourself.",
    ],
    keywords: ["소개", "서비스", "기능", "about"],
    links: [{ href: "/guide", label: ["사용 가이드 보기", "Open the user guide"] }],
  },
  {
    id: "no-account",
    category: "start",
    q: ["회원가입 없이도 쓸 수 있나요?", "Can I use intro without an account?"],
    a: [
      "네. 로그인하지 않아도 이력서·경험 보관함·설정을 이 브라우저에 저장하며 쓸 수 있어요. 로그인하면 이력서와 보관함을 계정에 암호화해 저장해 다른 기기에서 이어 쓸 수 있고, AI 기능과 ‘내 문의’도 쓸 수 있어요.",
      "Yes. Without signing in, your résumé, experience library and settings are saved in this browser. Sign in to keep your résumé and library encrypted in your account, pick up where you left off on other devices, and use the AI features and My inquiries.",
    ],
    keywords: ["회원가입", "비회원", "sign up"],
    links: [{ href: "/auth/signup", label: ["회원가입", "Create an account"] }],
  },
  {
    id: "devices",
    category: "start",
    q: ["휴대폰에서도 쓸 수 있나요?", "Does it work on my phone?"],
    a: [
      "이력서 작성과 지원 현황 확인은 휴대폰 브라우저에서도 돼요. 채용 사이트 빈칸 자동 작성은 PC Chrome에 연결 확장을 설치해야 해서 PC에서만 할 수 있어요.",
      "You can write your résumé and check Overview in a phone browser. Filling job-site forms needs the extension in Chrome on a PC, so that part works on a PC only.",
    ],
    keywords: ["모바일", "아이폰", "안드로이드", "mobile"],
  },
  // 이력서·저장
  {
    id: "storage",
    category: "resume",
    q: ["내 이력서는 어디에 저장되나요?", "Where is my résumé saved?"],
    a: [
      "로그인하지 않으면 이 브라우저에만 저장돼요. 로그인하면 계정(서버)에 회원마다 다른 키로 암호화해 저장하고, 운영자 화면에는 내용이 나타나지 않아요. 로그인한 동안 쓴 이력서는 이 브라우저에 따로 남기지 않아 로그아웃하면 보이지 않아요.",
      "If you're not signed in, only in this browser. Once you sign in, it's saved to your account on our server, encrypted with a key unique to you, and its contents never appear in admin screens. While you're signed in nothing is kept separately in this browser, so it won't show after you sign out.",
    ],
    keywords: ["저장 위치", "암호화", "서버", "브라우저"],
    links: [{ href: "/settings/privacy", label: ["저장하는 항목 자세히 보기", "See what we store"] }],
  },
  {
    id: "attachments",
    category: "resume",
    q: ["첨부 파일도 계정에 저장되나요?", "Are attachments saved to my account?"],
    a: [
      "아니요. 경험별 첨부 파일은 로그인 여부와 관계없이 이 브라우저에만 저장되고 서버로 보내지 않아요. 다른 기기에서는 보이지 않으니 원본은 따로 보관하고, 채용 사이트에 올릴 파일은 직접 선택하세요.",
      "No. Attachments on your experiences stay in this browser only, signed in or not, and are never sent to our server. They won't appear on other devices, so keep the originals elsewhere and pick the files to upload to job sites yourself.",
    ],
    keywords: ["첨부", "파일", "포트폴리오", "PDF", "업로드", "attachment"],
  },
  {
    id: "move-local",
    category: "resume",
    q: ["로그인 전에 쓴 내용을 계정으로 옮길 수 있나요?", "Can I move what I wrote before signing in to my account?"],
    a: [
      "네. 로그인한 뒤 내 이력서 화면의 ‘계정에 올리기’, 경험 보관함의 ‘계정에 저장’을 누르면 옮겨요. 누르기 전에는 올리지 않고, 옮긴 뒤에는 이 브라우저의 사본을 지워요.",
      "Yes. After signing in, press “Upload to account” on My résumé, or “Save to account” in the experience library. Nothing is uploaded until you do, and once it's moved, the copy in this browser is deleted.",
    ],
    keywords: ["옮기기", "사본", "동기화", "sync"],
    links: [{ href: "/dashboard", label: ["내 이력서로 가기", "Go to My résumé"] }],
  },
  // 채용 사이트 자동 작성
  {
    id: "supported",
    category: "autofill",
    q: ["어떤 채용 양식에서 자동 작성할 수 있나요?", "Which application forms can be filled automatically?"],
    a: [
      "PC Chrome(106 이상)에 연결 확장을 설치하면 이름·학교·회사·담당 업무처럼 이름표가 있는 일반 글 입력칸을 채울 수 있어요. 페이지 안에 끼워 넣은 프레임의 양식도 채워요. 선택 상자·체크박스, 사이트 전용 편집기, 파일 첨부는 직접 작성해야 해요. 지원이 필요한 양식은 문의로 알려 주세요.",
      "With the extension in Chrome 106 or later on a PC, intro fills labeled text fields such as name, school, company and responsibilities, including forms embedded in a frame. Dropdowns, checkboxes, site-specific editors and file uploads still need to be filled by hand. If a form you need isn't supported, tell us through an inquiry.",
    ],
    keywords: ["지원 범위", "크롬", "Chrome", "확장", "양식", "입력칸"],
  },
  {
    id: "install",
    category: "autofill",
    q: ["연결 확장은 어떻게 설치하고 연결하나요?", "How do I install and connect the extension?"],
    a: [
      "채용 사이트 화면의 ‘처음 연결하는 방법’에서 확장 파일을 내려받아 압축을 풀고, Chrome 확장 프로그램 화면에서 개발자 모드를 켠 뒤 그 폴더를 로드하세요. 그다음 Intro 탭에서 확장 아이콘을 누르고, 채용 사이트의 지원서 작성 화면에서 한 번 더 누르면 연결돼요.",
      "On the Job sites page, open “How to connect a site”, download the extension and unzip it. Turn on Developer mode on Chrome's Extensions page and load that folder. Then click the extension icon on the intro tab, and once more on the job site's application page to connect it.",
    ],
    keywords: ["설치", "확장 프로그램", "개발자 모드", "zip", "extension"],
    links: [{ href: "/job-sites", label: ["채용 사이트 열기", "Open Job sites"] }],
  },
  {
    id: "edit",
    category: "autofill",
    q: ["이미 작성한 지원서 내용도 바꿀 수 있나요?", "Can it change answers I already wrote?"],
    a: [
      "자동 작성은 빈칸만 채워요. 이미 내용이 있는 칸은 ‘채용 양식에 작성’의 문항별 검토에서 기존 내용과 제안을 함께 보고 바꿀 항목만 골라 반영하세요. 검토하는 동안 사이트에서 다시 고친 칸은 건너뛰어요.",
      "Autofill only fills empty fields. For fields that already have text, use the per-question review in “Fill an application” to compare the existing text with the suggestion and choose which ones to replace. Fields you change on the site during the review are skipped.",
    ],
    keywords: ["수정", "덮어쓰기", "기존 답변", "검토"],
    links: [{ href: "/apply-assist", label: ["채용 양식에 작성 열기", "Open Fill an application"] }],
  },
  {
    id: "submit",
    category: "autofill",
    q: ["자동 작성하면 바로 제출되나요?", "Does autofill submit my application?"],
    a: [
      "아니요. Intro와 연결 확장은 제출 버튼을 누르지 않아요. 채워진 내용과 회사명·분량을 채용 사이트에서 확인한 뒤 직접 제출하세요. 사이트가 입력 중인 내용을 자체적으로 임시 저장할 수는 있어요.",
      "No. intro and the extension never click a submit button. Check the filled text, company name and length on the job site, then submit it yourself. The site may save what's been entered as a draft on its own.",
    ],
    keywords: ["제출", "지원 완료", "임시 저장"],
  },
  {
    id: "password",
    category: "autofill",
    q: ["채용 사이트 비밀번호를 Intro에 알려 줘야 하나요?", "Do I need to give intro my job-site password?"],
    a: [
      "아니요. Intro는 다른 사이트의 비밀번호를 받지도 저장하지도 않아요. 채용 사이트에는 직접 로그인하고, 연결 확장은 내가 아이콘을 누른 탭에서만 동작해요. 비밀번호 칸이 있는 양식은 읽거나 채우지 않아요.",
      "No. intro never asks for or stores your passwords for other sites. You sign in to job sites yourself, and the extension only works in the tab where you click its icon. It doesn't read or fill forms that contain a password field.",
    ],
    keywords: ["비밀번호", "로그인 정보", "보안", "password"],
  },
  {
    id: "char-count",
    category: "autofill",
    q: ["사이트마다 글자수가 다르게 나와요.", "Why do character counts differ between sites?"],
    a: [
      "채용 사이트마다 공백·줄바꿈·한글을 세는 방식(공백 포함/제외, 줄바꿈 1자/2자, 바이트)이 달라요. 공고 가져오기의 ‘이 사이트가 글자수를 어떻게 세는지 맞춰 보기’에 시험 문장을 넣고 사이트가 보여 준 숫자를 적으면 어떤 규칙인지 찾아 줘요.",
      "Job sites count spaces, line breaks and Korean characters differently: with or without spaces, a line break as one or two characters, or in bytes. Open “Check how this site counts characters” in Import posting, enter the test sentence on the site and type in the number it shows; intro works out which rule the site uses.",
    ],
    keywords: ["글자수", "바이트", "줄바꿈", "공백", "분량"],
    links: [{ href: "/postings/new", label: ["공고 가져오기 열기", "Open Import posting"] }],
  },
  // 해외 채용(일본·영어)
  {
    id: "japan-sites",
    category: "japan",
    q: ["일본 채용 사이트에도 쓸 수 있나요?", "Can I use it on Japanese job sites?"],
    a: [
      "네. 마이나비·KOREC·리쿠나비·마이나비 전직·doda 지원서를 연결할 수 있어요. 일본 공고에서 작성하면 일본어판으로 쓸지 한국어 원본으로 쓸지 고르고, 일본어판이 없거나 원문이 바뀐 항목은 AI가 먼저 옮긴 뒤 작성해요(로그인 필요).",
      "Yes. You can connect applications on Mynavi, KOREC, Rikunabi, Mynavi Tenshoku and doda. On a Japanese posting you choose between your Japanese version and the Korean original. Items with no Japanese yet, or whose original has changed, are translated by AI first and then filled in (sign-in required).",
    ],
    keywords: ["일본", "마이나비", "KOREC", "리쿠나비", "doda", "ES", "エントリーシート"],
    links: [{ href: "/job-sites", label: ["채용 사이트 열기", "Open Job sites"] }],
  },
  {
    id: "translation",
    category: "japan",
    q: ["일본어판은 어떻게 만드나요?", "How is the Japanese version made?"],
    a: [
      "내 이력서의 일본어판 화면에서 한국어 원문 옆에 직접 쓰거나, 로그인한 뒤 AI 일본어 변환을 요청할 수 있어요. AI에는 이름·연락처·주소 같은 인적 사항을 가린 채 보내고 인적 사항 칸은 원본 값을 써요. 이름 읽기(フリガナ)는 이 기기에서 제안하고, 원문이 바뀐 항목은 표시해 줘요. 로그인하지 않으면 일본어판도 이 브라우저에 저장돼요. 제출 전에 꼭 확인하세요.",
      "On the Japanese tab of My résumé, write beside the Korean original yourself, or sign in and ask AI to translate. Personal details such as your name, contact information and address are masked before anything goes to the AI, and those fields keep their original values. Name readings (フリガナ) are suggested on your device, and items whose Korean original changed are flagged. If you're not signed in, the Japanese version is saved in this browser too. Always review it before you submit.",
    ],
    keywords: ["일본어", "번역", "변환", "후리가나", "フリガナ", "가타카나"],
    links: [{ href: "/dashboard?view=ja", label: ["일본어판 열기", "Open the Japanese version"] }],
  },
  {
    id: "english",
    category: "japan",
    q: ["영어 공고에도 쓸 수 있나요?", "Can I use it for English postings?"],
    a: [
      "네. 내 이력서의 영어 지원용 화면에서 영문판을 직접 쓰거나 로그인한 뒤 AI로 옮길 수 있어요. Greenhouse·Lever·Workday·LinkedIn 같은 글로벌 채용 양식과, 원티드·잡코리아처럼 한국 사이트라도 공고 제목이 영어인 공고는 영문판으로 작성해요. 이름은 인적 사항의 영문 이름(First name·Last name)을 쓰고, \"300 words max\" 같은 단어 수 제한을 지켜요. 단계가 나뉜 양식은 지금 보이는 단계만 채우고, 비자·성별 같은 선택 질문은 채우지 않아요.",
      "Yes. Write the English version on the English tab of My résumé, or sign in and have AI translate it. Global forms such as Greenhouse, Lever, Workday and LinkedIn, and postings with English titles on Korean sites like Wanted or JobKorea, are filled from the English version. Your name comes from the English first and last name in your personal details, and word limits like \"300 words max\" are respected. Multi-step forms are filled one visible step at a time, and questions such as visa status or gender are left to you.",
    ],
    keywords: ["영어", "영문", "English", "Greenhouse", "Lever", "Workday", "LinkedIn", "words"],
    links: [{ href: "/dashboard?view=en", label: ["영문판 열기", "Open the English version"] }],
  },
  // 지원 현황·AI
  {
    id: "ai-login",
    category: "ai",
    q: ["AI 기능은 로그인해야 쓸 수 있나요?", "Do AI features require signing in?"],
    a: [
      "네. 작업실의 AI 초안, AI 일본어·영어 변환, 지원 현황의 AI 피드백, 경험 보관함의 AI 추천은 로그인한 계정에서 시간당 정해진 횟수까지 쓸 수 있어요. 로그인하지 않으면 작업실에서 예시 초안만 보여 줘요. 덜 쓴 부분 점검과 공고별 바로 비교는 AI 없이 동작해서 로그인하지 않아도 돼요.",
      "Yes. AI drafts in the workspace, AI translation into Japanese or English, AI feedback in Overview and AI recommendations in the experience library are available to signed-in accounts, up to a set number of requests per hour. Without signing in, the workspace shows a sample draft only. Checking for unfinished parts and comparing against a posting don't use AI, so they work without signing in.",
    ],
    keywords: ["AI", "횟수", "한도", "피드백", "추천"],
  },
  {
    id: "ai-data",
    category: "ai",
    q: ["AI에는 내 글이 어떻게 전달되나요?", "What does the AI receive?"],
    a: [
      "내가 요청한 글만 서버를 거쳐 AI 제공자에게 보내요. 이름·이메일·전화번호 같은 인적 사항은 자리표시로 가린 채 보내고 결과에서 되돌려요. 서버는 보낸 글과 피드백·추천 결과를 저장하지 않고, 보안 감사 기록에는 시각과 글자 수 같은 숫자만 남겨요. AI 피드백은 이 탭 화면에만 보이고 새로 고치면 사라져요.",
      "Only the text you choose is sent, through our server, to the AI provider. Personal details such as your name, email and phone number are replaced with placeholders before sending and restored in the result. Our server doesn't keep the text it sent or the feedback and recommendations it got back; the security audit log records only numbers such as the time and character counts. AI feedback is shown in this tab only and disappears when you reload.",
    ],
    keywords: ["개인정보", "마스킹", "학습", "privacy"],
    links: [{ href: "/settings/privacy", label: ["개인정보처리방침", "Privacy policy"] }],
  },
  {
    id: "company-draft",
    category: "ai",
    q: ["회사마다 다른 자기소개서는 어떻게 쓰나요?", "How do I write a different cover letter for each company?"],
    a: [
      "공고 가져오기로 회사의 인재상·필수/우대 기술·문항을 읽어 두면, 작업실의 ‘경험으로 초안 쓰기’와 ‘모든 문항 초안 쓰기’가 문항과 그 회사의 인재상·기술에 맞는 경험을 내 이력서와 경험 보관함에서 골라 초안을 써요. 앞 문항에 쓴 경험은 다음 문항에서 되도록 피하고, 고른 경험과 이유는 ‘이 답변의 근거’에 보여요. 초안은 직접 적용하기 전까지 답변에 들어가지 않아요.",
      "Import the posting first so intro reads the company's ideal candidate, required and preferred skills and questions. Then “Draft from my experiences” and “Draft every question” in the workspace pick the experiences from your résumé and experience library that fit each question and that company, and write drafts. Experiences used for one question are avoided for the next where possible, and the picks and reasons appear under “Evidence for this answer”. A draft never goes into your answer until you apply it.",
    ],
    keywords: ["자기소개서", "자소서", "인재상", "회사별", "문항", "초안", "모든 문항"],
    links: [{ href: "/postings/new", label: ["공고 가져오기", "Import a posting"] }],
  },
  // 경험 보관함
  {
    id: "library",
    category: "library",
    q: ["경험 보관함은 무엇에 쓰나요?", "What is the experience library for?"],
    a: [
      "기술 스택·강점·활동(동아리·대외활동·수상·자격증 등)을 직접 추가하고 이력서의 경력·프로젝트와 함께 모아 봐요. 항목을 골라 공고의 필수·우대 기술과 인재상에 맞는지 바로 비교하고, 공고별 이력서로 넣을 항목과 순서를 정할 수 있어요. 기본 이력서는 바뀌지 않아요.",
      "Add your tech stack, strengths and activities (clubs, extracurriculars, awards, certifications and more), and see them alongside the career and project entries in your résumé. Pick items to check them against a posting's required and preferred skills and the kind of person it's looking for, then choose which items go into a résumé for that posting, and in what order. Your main résumé stays unchanged.",
    ],
    keywords: ["보관함", "기술 스택", "강점", "활동", "자격증"],
    links: [{ href: "/vault", label: ["경험 보관함 열기", "Open the library"] }],
  },
  {
    id: "recommend",
    category: "library",
    q: ["AI 추천을 받으면 무엇이 전송되나요?", "What is sent when I ask for AI recommendations?"],
    a: [
      "요청할 때마다 동의 창을 띄우고, 고른 항목(1~20개)의 제목·내용·기간·태그와 공고의 회사·직무·인재상·기술·문항만 보내요. 링크와 첨부 파일은 보내지 않아요. 추천은 참고용이고, 추천 순서는 공고별 이력서에 적용할 때만 저장돼요.",
      "A consent dialog appears every time. Only the title, text, period and tags of the items you pick (1 to 20) and the posting's company, role, ideal candidate, skills and questions are sent; links and attachments never are. Recommendations are for reference, and the suggested order is saved only when you apply it to a résumé for that posting.",
    ],
    keywords: ["추천", "동의", "전송"],
  },
  {
    id: "variant-autofill",
    category: "library",
    q: ["공고별 이력서로 자동 작성할 수 있나요?", "Can autofill use a résumé tailored to a posting?"],
    a: [
      "네. 채용 사이트에서 작성(또는 빈칸 자동 작성)을 누르면 확인 창에서 ‘기본 이력서’와 공고별 이력서 중 고를 수 있어요. 지원서 제목에 회사명이 있으면 그 공고별 이력서를 먼저 골라 둬요. 공고별 이력서에 넣은 경력·프로젝트만 그 순서로, 공고용 성과·자기소개·지원 동기 문구로 채우고 기본 이력서는 바뀌지 않아요. 일본어판·영문판으로 작성할 때는 기본 이력서를 써요.",
      "Yes. When you press Write (or Autofill empty fields) on a job site, the confirmation lets you choose your main résumé or a tailored one. If the application title contains the company name, that tailored résumé is preselected. Only the career and project entries you chose are filled, in that order, with the wording you tailored for the posting; your main résumé stays the same. Japanese and English versions always use your main résumé.",
    ],
    keywords: ["맞춤 이력서", "복사"],
  },
  // 계정·보안·탈퇴
  {
    id: "sign-in",
    category: "account",
    q: ["비밀번호 없이 어떻게 로그인하나요?", "How do I sign in without a password?"],
    a: [
      "이메일로 받은 확인 코드나 패스키(지문·얼굴)로 로그인해요. 로그인 화면에 버튼이 보이면 카카오·네이버·Google 계정도 쓸 수 있어요. 패스키를 등록한 계정은 이메일 코드로 로그인할 때 패스키나 복구 코드로 한 번 더 확인해요.",
      "Sign in with a code sent to your email, or with a passkey (fingerprint or face). If the buttons appear on the sign-in page, you can also use Kakao, Naver or Google. If your account has a passkey, signing in with an email code asks for one more check: your passkey or a recovery code.",
    ],
    keywords: ["로그인", "패스키", "카카오", "네이버", "구글", "복구 코드"],
    links: [{ href: "/auth/login", label: ["로그인", "Sign in"] }],
  },
  {
    id: "operator",
    category: "account",
    q: ["운영자가 내 이력서를 볼 수 있나요?", "Can the operator see my résumé?"],
    a: [
      "아니요. 이력서·경험 보관함·공고별 이력서는 회원마다 다른 키로 암호화해 저장하고 관리자 화면에 내용이 나타나지 않아요. 운영자가 읽는 것은 내가 고객센터로 보낸 문의뿐이며, 문의를 열거나 답할 때마다 보안 감사 기록에 남아요.",
      "No. Your résumé, experience library and posting résumés are encrypted with a key unique to you, and their contents never appear in admin screens. The operator reads only the inquiries you send to the help center, and every time one is opened or answered, it's written to the security audit log.",
    ],
    keywords: ["운영자", "관리자", "열람"],
  },
  {
    id: "delete",
    category: "account",
    q: ["탈퇴하면 내 데이터는 어떻게 되나요?", "What happens to my data if I delete my account?"],
    a: [
      "계정 화면에서 본인 확인을 거쳐 탈퇴할 수 있어요. 계정과 로그인 정보, 서버에 저장한 이력서·보관함·문의를 바로 지우고, 암호화에 쓰던 내 키를 먼저 파기해 이력서와 보관함은 백업에서도 되살릴 수 없게 해요. 이 브라우저의 이력서·첨부 파일·설정도 함께 지울 수 있어요. 채용 사이트에 이미 입력한 내용은 그 사이트에서 지워야 해요.",
      "Delete your account from the Account page after confirming it's you. Your account, sign-in details and the résumés, library and inquiries on our server are deleted right away, and because your encryption key is destroyed first, your résumé and library can't be restored even from backups. You can also clear the résumé, attachments and settings in this browser. Anything already entered on job sites has to be deleted on those sites.",
    ],
    keywords: ["탈퇴", "삭제", "파기", "계정 삭제"],
    links: [{ href: "/settings/account", label: ["계정 열기", "Open Account"] }],
  },
  {
    id: "inquiry",
    category: "account",
    q: ["보낸 문의와 답변은 어디서 보나요?", "Where can I see my inquiries and replies?"],
    a: [
      "로그인한 상태에서 보낸 문의는 이 화면 아래 ‘내 문의’에서 접수 상태와 운영자 답변을 볼 수 있고, 직접 지울 수도 있어요. 로그인하지 않았거나 서버에 연결할 수 없을 때는 메일 앱으로 보내게 되고, 답장은 보낸 메일 주소로 받아요.",
      "Inquiries you send while signed in are listed under “My inquiries” at the bottom of this page, with their status and our reply, and you can delete them. If you're not signed in or our server can't be reached, your mail app sends the message instead, and we reply to that address.",
    ],
    keywords: ["문의", "답변", "고객센터", "메일"],
  },
];
