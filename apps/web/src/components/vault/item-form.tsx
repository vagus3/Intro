"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { useCopy } from "@/components/display-preferences";
import { Dropdown } from "@/components/dropdown";
import { draftToItems, CATEGORY_LABEL, LIMITS, type ActivityCategory, type ItemDraft, type SkillLevel, type VaultItem, type VaultItemKind } from "@/lib/vault-items";
import { itemStore } from "@/lib/vault-store";

type Props = {
  kind: VaultItemKind;
  editing: VaultItem | null;
  items: VaultItem[];
  onDone: () => void;
  /** 수정 중인 항목을 지운다(확인 창은 부른 쪽이 띄운다). */
  onDelete?: () => void;
};

function initialDraft(editing: VaultItem | null): ItemDraft {
  if (!editing) {
    return { title: "", detail: "", level: "", category: "", org: "", period: "", linksText: "", tagsText: "", star: null };
  }
  return {
    title: editing.title,
    detail: editing.detail,
    level: editing.level,
    category: editing.category,
    org: editing.org,
    period: editing.period,
    linksText: editing.links.map(link => link.url).join("\n"),
    tagsText: editing.tags.join(", "),
    star: editing.star,
  };
}

const LEVELS: Array<[SkillLevel, string, string]> = [
  ["", "선택 안 함", "Not set"],
  ["learning", "배우는 중", "Learning"],
  ["used", "프로젝트에 써 봄", "Used in projects"],
  ["confident", "자신 있음", "Confident"],
];

const CATEGORIES = Object.keys(CATEGORY_LABEL) as ActivityCategory[];

export function ItemForm({ kind, editing, items, onDone, onDelete }: Props) {
  const t = useCopy();
  const [draft, setDraft] = useState<ItemDraft>(() => initialDraft(editing));
  const [star, setStar] = useState(() => Boolean(editing?.star));
  const [error, setError] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);

  const titleLabel = kind === "skill" ? t("기술 이름", "Skill name") : kind === "trait" ? t("강점", "Strength") : t("활동명", "Activity name");
  const detailLabel = kind === "skill" ? t("사용 경험 한 줄", "Where you used it") : kind === "trait" ? t("근거가 되는 경험 한두 문장", "An example that shows it") : t("설명", "Description");

  function patch(next: Partial<ItemDraft>) {
    setDraft(current => ({ ...current, ...next }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = draftToItems(kind, { ...draft, star: star ? draft.star ?? { situation: "", task: "", action: "", result: "" } : null }, items, {
      editingId: editing?.id,
      makeId: () => crypto.randomUUID(),
      now: new Date().toISOString(),
    });
    if (!result.ok) {
      setError(
        result.error === "duplicate" ? t(`이미 있는 기술 스택이에요: ${(result.names ?? []).join(", ")}`, `Already in your library: ${(result.names ?? []).join(", ")}`)
        : result.error === "link" ? t("http 또는 https 주소만 넣을 수 있어요.", "Only http or https addresses can be added.")
        : result.error === "limit" ? t(`항목은 ${LIMITS.items}개까지 담을 수 있어요.`, `You can keep up to ${LIMITS.items} items.`)
        : t("이름을 입력하세요.", "Enter a name."),
      );
      return;
    }
    const saved = result.items;
    itemStore.change(current => (editing ? current.map(item => (item.id === editing.id ? saved[0] : item)) : [...current, ...saved]));
    onDone();
  }

  return (
    <form onSubmit={submit} className="sheet flex flex-col gap-4 p-5" aria-labelledby="item-form-heading" noValidate>
      <h2 id="item-form-heading" className="font-semibold">
        {editing ? t("항목 고치기", "Edit item") : kind === "skill" ? t("기술 스택 추가", "Add skill") : kind === "trait" ? t("성격·강점 추가", "Add strength") : t("활동 추가", "Add activity")}
      </h2>
      {error ? <p role="alert" className="text-sm text-over">{error}</p> : null}

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{titleLabel}</span>
        <input
          ref={first}
          value={draft.title}
          onChange={event => patch({ title: event.target.value })}
          maxLength={LIMITS.title * 2}
          aria-describedby={kind === "skill" && !editing ? "skill-help" : undefined}
          className="h-10 rounded-lg border border-rule bg-sheet px-3"
          placeholder={kind === "skill" ? "React, TypeScript" : undefined}
        />
        {kind === "skill" && !editing ? (
          <span id="skill-help" className="text-2xs text-ink-soft">{t("쉼표로 여러 개를 한 번에 넣을 수 있어요.", "Separate several with commas to add them at once.")}</span>
        ) : null}
      </label>

      {kind === "skill" ? (
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="font-medium">{t("수준", "Level")}</legend>
          <div className="flex flex-wrap gap-2">
            {LEVELS.map(([value, ko, en]) => (
              <label key={value || "none"} className="flex items-center gap-2">
                <input type="radio" name="level" value={value} checked={draft.level === value} onChange={() => patch({ level: value })} />
                {t(ko, en)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {kind === "activity" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1 text-sm">
            <span id="category-label" className="font-medium">{t("종류", "Type")}</span>
            <Dropdown<ActivityCategory>
              id="category"
              value={(draft.category || "other") as ActivityCategory}
              options={CATEGORIES.map(value => ({ value, label: t(CATEGORY_LABEL[value][0], CATEGORY_LABEL[value][1]) }))}
              onChange={value => patch({ category: value })}
            />
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t("기관·주최", "Organization")}</span>
            <input value={draft.org} onChange={event => patch({ org: event.target.value })} className="h-10 rounded-lg border border-rule bg-sheet px-3" />
          </label>
        </div>
      ) : null}

      {kind !== "skill" ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{detailLabel}</span>
          <textarea
            value={draft.detail}
            onChange={event => patch({ detail: event.target.value })}
            rows={3}
            className="rounded-lg border border-rule bg-sheet p-3 font-serif"
          />
        </label>
      ) : null}

      {kind === "skill" ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{detailLabel}</span>
          <input value={draft.detail} onChange={event => patch({ detail: event.target.value })} className="h-10 rounded-lg border border-rule bg-sheet px-3" />
        </label>
      ) : null}

      {kind === "activity" ? (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t("기간", "Period")}</span>
            <input value={draft.period} onChange={event => patch({ period: event.target.value })} placeholder="2025.03 – 2025.08" className="h-10 rounded-lg border border-rule bg-sheet px-3" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t("관련 링크 (한 줄에 하나)", "Links (one per line)")}</span>
            <textarea value={draft.linksText} onChange={event => patch({ linksText: event.target.value })} rows={2} className="rounded-lg border border-rule bg-sheet p-3" />
          </label>
          <details open={star} onToggle={event => setStar(event.currentTarget.open)} className="text-sm">
            <summary className="cursor-pointer font-medium">{t("STAR로 자세히 적기 (선택)", "Add details in STAR form (optional)")}</summary>
            <div className="mt-3 grid gap-3">
              {(["situation", "task", "action", "result"] as const).map(part => (
                <label key={part} className="flex flex-col gap-1">
                  <span>{t({ situation: "상황", task: "과제", action: "행동", result: "결과" }[part], { situation: "Situation", task: "Task", action: "Action", result: "Result" }[part])}</span>
                  <textarea
                    value={draft.star?.[part] ?? ""}
                    onChange={event => patch({ star: { situation: draft.star?.situation ?? "", task: draft.star?.task ?? "", action: draft.star?.action ?? "", result: draft.star?.result ?? "", [part]: event.target.value } })}
                    rows={2}
                    className="rounded-lg border border-rule bg-sheet p-3"
                  />
                </label>
              ))}
            </div>
          </details>
        </>
      ) : null}

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t("역량 태그 (쉼표로 구분)", "Tags (comma-separated)")}</span>
        <input value={draft.tagsText} onChange={event => patch({ tagsText: event.target.value })} className="h-10 rounded-lg border border-rule bg-sheet px-3" />
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white">
          {t("저장", "Save")}
        </button>
        <button type="button" onClick={onDone} className="h-10 rounded-full border border-rule px-5 text-sm">
          {t("취소", "Cancel")}
        </button>
        {editing && onDelete ? (
          <button type="button" id={`delete-${editing.id}`} onClick={onDelete} className="ml-auto h-10 rounded-full border border-over/40 px-5 text-sm text-over">
            {t("삭제", "Delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
