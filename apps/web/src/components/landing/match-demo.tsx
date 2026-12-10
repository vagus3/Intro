"use client";

import { useState } from "react";

import { MatchSummary } from "@/components/vault/match-summary";
import { CARD_KIND_LABEL, LEVEL_LABEL, type BankCard } from "@/lib/vault-items";
import { DEMO_DEFAULT_REFS, DEMO_POSTINGS, demoCards } from "@/lib/landing-demo";
import { postingTarget } from "@/lib/vault-match";

const cards = demoCards();

// 이력서 경력은 "이력서 경력", 나머지는 보관함 종류 이름. 설명은 기술의 수준, 경력의 회사 역할, 활동의 기간으로 둔다.
function cardKind(card: BankCard) {
  return card.source === "resume" ? "이력서 경력" : CARD_KIND_LABEL[card.kind][0];
}
function cardDetail(card: BankCard) {
  if (card.kind === "skill") return LEVEL_LABEL[card.level][0];
  if (card.kind === "career") return card.subtitle;
  if (card.kind === "activity") return card.period;
  return "";
}

export function MatchDemo() {
  const [postingId, setPostingId] = useState("hanbit-frontend");
  const [selected, setSelected] = useState<string[]>(DEMO_DEFAULT_REFS);
  const posting = DEMO_POSTINGS.find(item => item.id === postingId) ?? DEMO_POSTINGS[0];
  const chosen = cards.filter(card => selected.includes(card.ref));

  function toggle(ref: string) {
    setSelected(list => list.includes(ref) ? list.filter(item => item !== ref) : [...list, ref]);
  }

  return (
    <div className="match-lab">
      <fieldset className="match-postings">
        <legend>비교할 공고</legend>
        {DEMO_POSTINGS.map(item => (
          <label key={item.id}>
            <input type="radio" name="match-demo-posting" value={item.id} checked={item.id === posting.id}
              onChange={() => setPostingId(item.id)} />
            <span><strong>{item.company}</strong><small>{item.role}</small></span>
          </label>
        ))}
      </fieldset>
      <fieldset className="match-items">
        <legend>보관함에서 고르기</legend>
        <ul>
          {cards.map(card => (
            <li key={card.ref}>
              <label className="match-item">
                <input type="checkbox" checked={selected.includes(card.ref)} onChange={() => toggle(card.ref)} />
                <span>
                  <small>{cardKind(card)}</small>
                  <strong>{card.title}</strong>
                  {cardDetail(card) && <small>{cardDetail(card)}</small>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="match-result">
        <p className="match-result-title">{posting.company} 공고와 비교</p>
        <MatchSummary target={postingTarget(posting)} cards={chosen} />
      </div>
      <p className="match-note">AI 없이 이 기기에서 비교해요. 실제 보관함에서는 내 항목으로 비교하고, 로그인하면 AI 추천도 받을 수 있어요.</p>
    </div>
  );
}
