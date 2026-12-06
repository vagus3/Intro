"use client";

import { useId, useState } from "react";

import { suggestKana, toHiragana } from "@/lib/japanese";

// 이름 읽기는 서버로 보내지 않고 이 기기에서 가타카나·히라가나로 제안한다.
export function KanaDemo() {
  const [name, setName] = useState("김지원");
  const id = useId();
  const trimmed = name.trim();
  const katakana = suggestKana(trimmed);
  const hiragana = katakana ? toHiragana(katakana) : "";
  return (
    <div className="kana-lab">
      <p className="kana-lead">이름을 넣으면 일본 지원서에 쓸 읽기를 제안해요.</p>
      <div className="kana-field">
        <label htmlFor={id}>한글 이름</label>
        <input id={id} value={name} maxLength={20} autoComplete="off" spellCheck={false} lang="ko"
          onChange={event => setName(event.target.value)} />
      </div>
      <div className="kana-result" role="status">
        {katakana ? (
          <dl>
            <div><dt lang="ja">フリガナ</dt><dd lang="ja">{katakana}</dd></div>
            <div><dt lang="ja">ふりがな</dt><dd lang="ja">{hiragana}</dd></div>
          </dl>
        ) : (
          <p>{trimmed ? "한글로 쓴 이름을 넣어 보세요." : "이름을 넣으면 읽기를 제안해요."}</p>
        )}
      </div>
      <p className="kana-note">AI 없이 이 기기에서 만들어요. 제출 전에 꼭 확인하세요.</p>
    </div>
  );
}
