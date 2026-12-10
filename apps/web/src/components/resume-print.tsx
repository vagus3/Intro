"use client";

import { ArrowLeft, FileDown } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useCopy } from "@/components/display-preferences";
import { Button, LinkButton } from "@/components/ui";
import { localize } from "@/lib/translated";
import { useResumeRecord, useTranslatedVersion } from "@/lib/resume-store";
import { useItemsSnapshot } from "@/lib/vault-store";
import { DEFAULT_PRINT_OPTIONS, PRINT_HEADINGS, printDocument, printTitle, type PrintEntry, type PrintLang, type PrintOptions } from "@/lib/resume-print";

const LANGS: Array<[PrintLang, string]> = [["ko", "한국어"], ["ja", "日本語"], ["en", "English"]];

/**
 * 이력서 PDF: 내 이력서를 A4 문서로 정돈해 보여 주고, 브라우저 인쇄의 'PDF로 저장'으로 내려받게 한다.
 * 화면의 설정 칸은 인쇄에 나오지 않는다(print:hidden). 글은 서버로 보내지 않는다.
 */
export function ResumePrint() {
  const t = useCopy();
  const { record, status } = useResumeRecord();
  const itemSnap = useItemsSnapshot();
  const ja = useTranslatedVersion("ja");
  const en = useTranslatedVersion("en");
  const [options, setOptions] = useState<PrintOptions>(DEFAULT_PRINT_OPTIONS);

  const doc = useMemo(() => {
    const source = options.lang === "ko" ? record : localize(record, (options.lang === "ja" ? ja : en).version, options.lang);
    return printDocument(source, record, itemSnap.value, options);
  }, [record, ja, en, itemSnap.value, options]);
  const title = printTitle(doc);
  const head = PRINT_HEADINGS[doc.lang];

  // 인쇄 창의 'PDF로 저장' 기본 파일 이름은 문서 제목을 따른다. 화면 이동 뒤 Next가 메타데이터 제목을
  // 늦게 다시 쓰는 경우가 있어, 이 화면에 있는 동안은 제목이 바뀌면 되돌린다.
  useEffect(() => {
    const before = document.title;
    const apply = () => { if (document.title !== title) document.title = title; };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = before;
    };
  }, [title]);

  const set = <K extends keyof PrintOptions>(key: K, value: PrintOptions[K]) => setOptions(current => ({ ...current, [key]: value }));
  const check = (key: "contact" | "birthDate" | "intro" | "motivation" | "library", label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={options[key]} onChange={event => set(key, event.target.checked)} />
      {label}
    </label>
  );

  return (
    <div className="print-page mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-8 lg:flex-row lg:items-start">
      <aside aria-label={t("PDF 설정", "PDF settings")} className="flex w-full shrink-0 flex-col gap-5 print:hidden lg:sticky lg:top-6 lg:w-72">
        <div>
          <LinkButton variant="quiet" href="/dashboard" className="-ml-3.5">
            <ArrowLeft size={16} aria-hidden="true" />
            {t("내 이력서", "My résumé")}
          </LinkButton>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.01em]">{t("이력서 PDF", "Résumé PDF")}</h1>
          <p className="mt-1 text-sm text-ink-soft">{t("내 이력서를 A4 문서로 정리했어요. 넣을 항목을 고른 뒤 저장하세요.", "Your résumé laid out on A4. Choose what to include, then save.")}</p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">{t("언어", "Language")}</legend>
          <div className="flex flex-wrap gap-2">
            {LANGS.map(([value, label]) => (
              <label key={value} className="flex items-center gap-1.5 rounded-control border border-rule-strong bg-sheet px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-wash">
                <input type="radio" name="print-lang" value={value} checked={options.lang === value} onChange={() => set("lang", value)} />
                {label}
              </label>
            ))}
          </div>
          {options.lang !== "ko" && <p className="text-2xs text-ink-soft">{t("번역판 글을 쓰고, 연락처와 기술 이름은 원본을 써요. 보관함 활동·강점은 한국어판에만 넣어요.", "Uses your translated text; contact details and skill names come from the original. Library activities and strengths appear in the Korean version only.")}</p>}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">{t("넣을 항목", "Include")}</legend>
          {check("contact", t("연락처(휴대폰·이메일)", "Contact (phone, email)"))}
          {check("birthDate", t("생년월일", "Date of birth"))}
          <label className="flex flex-col gap-1 text-sm">
            <span>{t("주소", "Address")}</span>
            <select value={options.address} onChange={event => set("address", event.target.value as PrintOptions["address"])} className="h-9 rounded-control border border-rule-strong bg-sheet px-2 text-sm">
              <option value="none">{t("넣지 않음", "Don't include")}</option>
              <option value="residence">{t("시·도와 시·군·구만", "City and district only")}</option>
              <option value="full">{t("상세 주소까지", "Full address")}</option>
            </select>
          </label>
          {check("intro", t("자기소개", "Summary"))}
          {check("motivation", t("지원 동기", "Motivation"))}
          {check("library", t("보관함의 기술 스택·활동·강점", "Skills, activities and strengths from the library"))}
          <p className="text-2xs text-ink-soft">{t("생년월일·상세 주소는 꼭 필요한 공고에만 넣으세요.", "Include your date of birth or full address only when a posting asks for it.")}</p>
        </fieldset>

        <div className="flex flex-col gap-2">
          <Button id="save-pdf" variant="primary" onClick={() => window.print()} disabled={doc.empty || status === "loading"}>
            <FileDown size={16} aria-hidden="true" />
            {t("PDF로 저장", "Save as PDF")}
          </Button>
          <p className="text-2xs leading-relaxed text-ink-soft">
            {t(
              `인쇄 창에서 대상을 ‘PDF로 저장’으로 고르세요. 파일 이름은 ‘${title}’로 제안돼요. ‘머리글과 바닥글’을 끄면 더 깔끔해요. 글은 서버로 보내지 않아요.`,
              `In the print dialog, choose “Save as PDF”. The file name will be “${title}”. Turn off “Headers and footers” for a cleaner page. Nothing is sent to our server.`,
            )}
          </p>
        </div>
        {doc.untranslated > 0 && (
          <p role="status" className="rounded-control bg-over-wash px-3 py-2 text-sm text-over">
            {t(`번역하지 않은 경력·프로젝트 ${doc.untranslated}개는 빠졌어요.`, `${doc.untranslated} untranslated entries are left out.`)}{" "}
            <LinkButton href={`/dashboard?view=${doc.lang}`} className="mt-2">{t("번역판 채우기", "Fill in the translation")}</LinkButton>
          </p>
        )}
      </aside>

      <article lang={doc.lang} aria-label={t("인쇄할 이력서", "Résumé to print")} className="print-sheet">
        {doc.empty ? (
          <div className="flex flex-col items-start gap-3 py-10 print:hidden">
            <p className="text-ink-soft">{options.lang === "ko" ? t("아직 이력서에 적은 내용이 없어요.", "Your résumé is empty.") : t("이 언어의 번역판이 비어 있어요.", "This translation is empty.")}</p>
            <LinkButton variant="primary" href={options.lang === "ko" ? "/dashboard" : `/dashboard?view=${options.lang}`}>{t("이력서 작성하기", "Write your résumé")}</LinkButton>
          </div>
        ) : (
          <>
            <header className="border-b-2 border-ink pb-4">
              <h2 className="text-[26pt] font-semibold leading-tight tracking-[-0.01em] text-ink">{doc.name}</h2>
              {doc.subName && <p className="mt-0.5 text-[11pt] text-ink-soft">{doc.subName}</p>}
              {doc.contact.length > 0 && (
                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[9.5pt]">
                  {doc.contact.map(row => (
                    <div key={row.label} className="flex gap-1.5">
                      <dt className="text-ink-soft">{row.label}</dt>
                      <dd className="break-all text-ink">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </header>

            {doc.intro && <Block title={head.intro}><p className="whitespace-pre-line">{doc.intro}</p></Block>}
            {doc.education && (
              <Block title={head.education}>
                <p><strong className="font-semibold">{doc.education.school}</strong>{doc.education.major && <span className="text-ink-soft"> · {doc.education.major}</span>}</p>
              </Block>
            )}
            {doc.careers.length > 0 && <Block title={head.career}>{doc.careers.map(entry => <EntryBlock key={entry.id} entry={entry} />)}</Block>}
            {doc.projects.length > 0 && <Block title={head.project}>{doc.projects.map(entry => <EntryBlock key={entry.id} entry={entry} />)}</Block>}
            {doc.skills.length > 0 && (
              <Block title={head.skills}>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                  {doc.skills.map(group => (
                    <div key={group.level} className="contents">
                      <dt className="text-ink-soft">{group.level}</dt>
                      <dd>{group.names.join(", ")}</dd>
                    </div>
                  ))}
                </dl>
              </Block>
            )}
            {doc.activities.length > 0 && (
              <Block title={head.activities}>
                <ul className="flex flex-col gap-1.5">
                  {doc.activities.map(activity => (
                    <li key={`${activity.title}-${activity.meta}`} className="print-entry">
                      <span className="font-semibold">{activity.title}</span>
                      {activity.meta && <span className="text-ink-soft"> · {activity.meta}</span>}
                      {activity.detail && <p className="text-ink-soft">{activity.detail}</p>}
                    </li>
                  ))}
                </ul>
              </Block>
            )}
            {doc.strengths.length > 0 && <Block title={head.strengths}><p>{doc.strengths.join(" · ")}</p></Block>}
            {doc.motivation && <Block title={head.motivation}><p className="whitespace-pre-line">{doc.motivation}</p></Block>}
          </>
        )}
      </article>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="print-block mt-5">
      <h3 className="mb-2 border-b border-rule pb-1 text-[11pt] font-semibold tracking-wide text-accent">{title}</h3>
      <div className="flex flex-col gap-3 text-[10pt] leading-relaxed text-ink">{children}</div>
    </section>
  );
}

function EntryBlock({ entry }: { entry: PrintEntry }) {
  return (
    <div className="print-entry">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p>
          <strong className="font-semibold">{entry.title}</strong>
          {entry.role && <span className="text-ink-soft"> · {entry.role}</span>}
        </p>
        {entry.period && <p className="text-[9pt] tabular-nums text-ink-soft">{entry.period}</p>}
      </div>
      {entry.lines.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {entry.lines.map((line, index) => <li key={index}>{line}</li>)}
        </ul>
      )}
      {entry.links.length > 0 && <p className="mt-1 break-all text-[9pt] text-ink-soft">{entry.links.join("  ")}</p>}
    </div>
  );
}
