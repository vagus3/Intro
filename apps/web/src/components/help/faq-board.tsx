"use client";

import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { FAQ, FAQ_CATEGORIES, pick, type FaqCategoryId, type Lang } from "@/lib/help-faq";
import { faqIdFromHash, highlightSegments, searchFaq, type SearchCategory } from "@/lib/help-search";

import { useLocationHash } from "./use-location-hash";

type Props = {
  onAsk: (query: string, category: SearchCategory) => void;
};

function Highlighted({ text, tokens }: { text: string; tokens: readonly string[] }) {
  return (
    <>
      {highlightSegments(text, tokens).map((segment, index) =>
        segment.hit ? (
          <mark key={index} className="help-hit">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

export function FaqBoard({ onAsk }: Props) {
  const t = useCopy();
  const english = useDisplayPreference("english");
  const lang: Lang = english ? "en" : "ko";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategory>("all");
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const search = searchFaq(FAQ, query, category, lang);
  const target = faqIdFromHash(useLocationHash(), FAQ);
  const trimmed = query.trim();
  const categoryLabel = (id: FaqCategoryId) => {
    const found = FAQ_CATEGORIES.find((item) => item.id === id);
    return found ? pick(found.label, lang) : "";
  };

  function changeQuery(value: string) {
    setQuery(value);
    setToggled({});
  }

  function chooseCategory(next: SearchCategory) {
    setCategory(next);
    setToggled({});
  }

  function isOpen(id: string) {
    return toggled[id] ?? (id === target || (search.tokens.length > 0 && search.results.length <= 3));
  }

  return (
    <div className="help-board">
      <div className="help-search">
        <label htmlFor="faq-search" className="sr-only">
          {t("질문 검색", "Search questions")}
        </label>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          id="faq-search"
          value={query}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t("예: 첨부 파일, 일본어, 탈퇴", "e.g. attachments, Japanese, delete account")}
          onChange={(event) => changeQuery(event.target.value)}
        />
      </div>

      <div role="group" aria-label={t("분류", "Categories")} className="help-chips">
        <button type="button" aria-pressed={category === "all"} onClick={() => chooseCategory("all")}>
          {t("전체", "All")} <small>{search.counts.all}</small>
        </button>
        {FAQ_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={category === item.id}
            onClick={() => chooseCategory(item.id)}
          >
            {pick(item.label, lang)} <small>{search.counts[item.id]}</small>
          </button>
        ))}
      </div>

      <p role="status" className="help-status">
        {trimmed
          ? english
            ? `${search.results.length} results for “${trimmed}”`
            : `‘${trimmed}’ 검색 결과 ${search.results.length}개`
          : english
            ? `${search.results.length} questions`
            : `질문 ${search.results.length}개`}
      </p>

      {search.results.length > 0 ? (
        <ul className="faq-list">
          {search.results.map((entry) => (
            <li key={entry.id} id={"faq-" + entry.id} className="faq-entry">
              <details
                className="faq-item"
                open={isOpen(entry.id)}
                onToggle={(event) => {
                  const next = event.currentTarget.open;
                  if (next !== isOpen(entry.id)) setToggled((prev) => ({ ...prev, [entry.id]: next }));
                }}
              >
                <summary className="disclosure-trigger faq-question">
                  <Highlighted text={pick(entry.q, lang)} tokens={search.tokens} />
                  {category === "all" && <small>{categoryLabel(entry.category)}</small>}
                  <ChevronDown className="dropdown-chevron" aria-hidden="true" />
                </summary>
                <div className="faq-answer">
                  <p>
                    <Highlighted text={pick(entry.a, lang)} tokens={search.tokens} />
                  </p>
                  {entry.links?.map((link) => (
                    <Link key={link.href} href={link.href} className="text-action">
                      {pick(link.label, lang)}
                    </Link>
                  ))}
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : category !== "all" && search.counts.all > 0 ? (
        <div className="help-empty">
          <p>
            {t(
              `이 분류에는 맞는 질문이 없어요. 전체에서 ${search.counts.all}개를 찾았어요.`,
              `No matches in this category. ${search.counts.all} found in All.`,
            )}
          </p>
          <button type="button" className="text-action" onClick={() => chooseCategory("all")}>
            {t("전체에서 보기", "Show all results")}
          </button>
        </div>
      ) : (
        <div className="help-empty">
          <p>
            {english ? `No questions match “${trimmed}”.` : `‘${trimmed}’에 맞는 질문을 찾지 못했어요.`}
          </p>
          <p>{t("다른 낱말로 찾아보거나 문의를 남겨 주세요.", "Try other words, or send us a message.")}</p>
          <div className="help-empty-actions">
            <button type="button" className="action-solid" onClick={() => onAsk(query, category)}>
              {t("문의하기", "Ask us")}
            </button>
            <button type="button" className="text-action" onClick={() => changeQuery("")}>
              {t("검색어 지우기", "Clear search")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
