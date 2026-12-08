"use client";

import { Languages } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { NameDemo, type DemoLanguage } from "@/components/landing/name-demo";

type Point = {title: string; body: ReactNode};
type Copy = {title: ReactNode; lead: string; points: Point[]; link: string; href: string};

// 공고 언어마다 번역판과 입력칸 처리를 보여 준다. 이름 읽기·영문 이름 제안은 이 기기 안에서만 계산한다.
const copy: Record<DemoLanguage, Copy> = {
  ja: {
    title: <>일본 공고에는<br />일본어판으로</>,
    lead: "한국어 이력서 옆에 일본어판을 따로 두고, 일본 채용 사이트에는 일본어판으로 작성해요. 일본어판은 직접 고치거나 로그인한 뒤 AI로 옮길 수 있어요. 한국어 원문을 고치면 다시 옮겨야 할 항목을 알려 줘요.",
    points: [
      {title:"일본식 입력칸", body:<><span lang="ja">氏名·フリガナ</span>는 성과 이름 칸에 나눠 넣고, <span lang="ja">自己PR·志望動機</span> 칸을 찾아 채워요.</>},
      {title:"글자 수 제한", body:<><span lang="ja">「400字以内」</span> 같은 제한을 읽고, 넘치는 문장 앞에서 멈춰요.</>},
    ],
    link: "일본어판 열기",
    href: "/dashboard?view=ja",
  },
  en: {
    title: <>영어 공고에는<br />영문판으로</>,
    lead: "한국어 이력서 옆에 영문판을 따로 두고, Greenhouse·Lever·Workday·LinkedIn 같은 글로벌 채용 양식에는 영문판으로 작성해요. 원티드·잡코리아에서도 공고 제목이 영어면 영문판을 골라요. 영문판은 직접 고치거나 로그인한 뒤 AI로 옮길 수 있어요.",
    points: [
      {title:"영문 입력칸", body:<><span lang="en">First name·Last name</span>은 인적 사항의 영문 이름으로 나눠 넣고, <span lang="en">Why do you want to join?</span> 같은 칸을 찾아 채워요.</>},
      {title:"단어 수 제한", body:<><span lang="en">“300 words max”</span> 같은 제한을 읽고, 넘치는 문장 앞에서 멈춰요.</>},
    ],
    link: "영문판 열기",
    href: "/dashboard?view=en",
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
          <span lang="en">English</span>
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
      <NameDemo language={language} />
      <div className="feature-links"><Link href={text.href}>{text.link}</Link></div>
    </>
  );
}
