"use client";

import { Languages } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { NameDemo, type DemoLanguage } from "@/components/landing/name-demo";

type Point = {title: string; body: ReactNode};
type Copy = {title: ReactNode; lead: string; points: Point[]; note?: string; link: string};

// 일본어만 실제로 옮길 수 있다. 영어는 안내와 이름 표기 제안(이 기기 안)만 보여 주고, 준비 중임을 밝힌다.
const copy: Record<DemoLanguage, Copy> = {
  ja: {
    title: <>일본 공고에는<br />일본어판으로</>,
    lead: "한국어 이력서 옆에 일본어판을 따로 두고, 일본 채용 사이트에는 일본어판으로 작성해요. 일본어판은 직접 고치거나 로그인한 뒤 AI로 옮길 수 있어요. 한국어 원문을 고치면 다시 옮겨야 할 항목을 알려 줘요.",
    points: [
      {title:"일본식 입력칸", body:<><span lang="ja">氏名·フリガナ</span>는 성과 이름 칸에 나눠 넣고, <span lang="ja">自己PR·志望動機</span> 칸을 찾아 채워요.</>},
      {title:"글자 수 제한", body:<><span lang="ja">「400字以内」</span> 같은 제한을 읽고, 넘치는 문장 앞에서 멈춰요.</>},
    ],
    link: "일본어판 열기",
  },
  en: {
    title: <>영어 공고도<br />영문판으로</>,
    lead: "한국어 이력서 옆에 영문판을 따로 두고 영어 공고에 쓰는 기능을 준비하고 있어요. 지금 AI로 옮길 수 있는 언어는 일본어예요. 아래 영문 이름 제안은 지금도 이 기기에서 써 볼 수 있어요.",
    points: [
      {title:"영문 입력칸", body:<>영문 양식에는 <span lang="en">First name·Last name</span>이 나뉘어 있고, <span lang="en">Cover letter</span> 칸이 따로 있는 곳이 많아요.</>},
      {title:"글자 수 제한", body:<><span lang="en">“Maximum 500 words”</span>처럼 글자 수 대신 단어 수로 제한하는 곳이 많아요.</>},
    ],
    note: "영문판 작성은 아직 준비 중이에요. 지금은 일본어판만 쓸 수 있어요.",
    link: "지금 쓸 수 있는 일본어판 열기",
  },
};

export function LanguageShowcase() {
  const [language, setLanguage] = useState<DemoLanguage>("ja");
  const text = copy[language];
  return (
    <>
      <div className="language-switch" role="group" aria-label="공고 언어">
        <button type="button" aria-pressed={language === "ja"} onClick={() => setLanguage("ja")}>
          <span lang="ja">日本語</span>
        </button>
        <button type="button" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>
          <span lang="en">English</span><span className="switch-badge">준비 중</span>
        </button>
      </div>
      <Languages size={28} strokeWidth={1.6} aria-hidden="true" />
      <h2 id="japan-title">{text.title}</h2>
      <p>{text.lead}</p>
      <ul className="feature-points">
        {text.points.map(point => (
          <li key={point.title}><strong>{point.title}</strong><span>{point.body}</span></li>
        ))}
      </ul>
      {text.note && <p className="lang-note">{text.note}</p>}
      <NameDemo language={language} />
      <div className="feature-links"><Link href="/dashboard?view=ja">{text.link}</Link></div>
    </>
  );
}
