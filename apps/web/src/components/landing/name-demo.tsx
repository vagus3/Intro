"use client";

import { useId, useState } from "react";

import { suggestKana, toHiragana } from "@/lib/japanese";
import { romanizeName } from "@/lib/romanize";

export type DemoLanguage = "ja" | "en";

// 이름 읽기·영문 표기는 서버로 보내지 않고 이 기기에서 제안한다.
export function NameDemo({language}: {language: DemoLanguage}) {
  const [name, setName] = useState("김지원");
  const id = useId();
  const trimmed = name.trim();
  const katakana = language === "ja" ? suggestKana(trimmed) : "";
  const hiragana = katakana ? toHiragana(katakana) : "";
  const roman = language === "en" ? romanizeName(trimmed) : null;
  const ready = language === "ja" ? Boolean(katakana) : Boolean(roman);
  return (
    <div className="kana-lab">
      <p className="kana-lead">
        {language === "ja" ? "이름을 넣으면 일본 지원서에 쓸 읽기를 제안해요." : "이름을 넣으면 영문 지원서에 쓸 영문 표기를 제안해요."}
      </p>
      <div className="kana-field">
        <label htmlFor={id}>한글 이름</label>
        <input id={id} value={name} maxLength={20} autoComplete="off" spellCheck={false} lang="ko"
          onChange={event => setName(event.target.value)} />
      </div>
      <div className="kana-result" role="status">
        {ready && language === "ja" && (
          <dl>
            <div><dt lang="ja">フリガナ</dt><dd lang="ja">{katakana}</dd></div>
            <div><dt lang="ja">ふりがな</dt><dd lang="ja">{hiragana}</dd></div>
          </dl>
        )}
        {ready && roman && (
          <dl>
            <div><dt lang="en">First name</dt><dd lang="en">{roman.given || "-"}</dd></div>
            <div><dt lang="en">Last name</dt><dd lang="en">{roman.family}</dd></div>
          </dl>
        )}
        {!ready && <p>{trimmed ? "한글로 쓴 이름을 넣어 보세요." : "이름을 넣으면 표기를 제안해요."}</p>}
      </div>
      <p className="kana-note">
        {language === "ja" ? "AI 없이 이 기기에서 만들어요. 제출 전에 꼭 확인하세요."
          : "AI 없이 이 기기에서 만들어요. 여권에 적힌 영문 이름과 같은지 꼭 확인하세요."}
      </p>
    </div>
  );
}
