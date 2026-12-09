"use client";

import { ChevronDown, ExternalLink } from "lucide-react";

import { useCopy } from "./display-preferences";
import { countingLabel, fieldLabel, flowLabels, nameLabels, siteForm, statusLabels, type FormStatus } from "@/lib/site-forms";

function Status({ status }: { status: FormStatus }) {
  const t = useCopy();
  return <span className="site-form-status" data-status={status}>{t(statusLabels[status].ko, statusLabels[status].en)}</span>;
}

/**
 * 채용 사이트 카드 안의 '양식 기준'. AI가 사이트에 들어가 보지 않아도 쓰는 기준과 같은 내용이다.
 * 확인 전 기본값은 그렇게 표시하고, 지원서 화면·공고에 적힌 기준이 있으면 그쪽이 우선이라고 알린다.
 */
export function SiteFormStandard({ siteId }: { siteId: string }) {
  const t = useCopy();
  const form = siteForm(siteId);
  if (!form) return null;
  const verified = new Set(form.verified_fields ?? []);
  const required = new Set(form.required ?? []);
  const counting = countingLabel(form);
  return (
    <details className="site-form">
      <summary>
        <span>{t("양식 기준", "Form standard")}</span>
        <Status status={form.status} />
        <ChevronDown size={16} aria-hidden="true" className="site-form-chevron" />
      </summary>
      <dl>
        <div><dt>{t("지원 방식", "How you apply")}</dt><dd>{t(flowLabels[form.flow].ko, flowLabels[form.flow].en)}</dd></div>
        <div><dt>{t("이름 칸", "Name fields")}</dt><dd>{t(nameLabels[form.name].ko, nameLabels[form.name].en)}</dd></div>
        <div>
          <dt>{t("지원서 항목", "Fields")}</dt>
          <dd>
            <ul className="site-form-fields">
              {form.fields.map(key => (
                <li key={key} data-verified={verified.has(key) || undefined}>
                  {t(fieldLabel(key).ko, fieldLabel(key).en)}{required.has(key) && <span className="site-form-required">{t(" (필수)", " (required)")}</span>}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div><dt>{t("문항 분량 세기", "Answer length")}</dt><dd>{t(counting.ko, counting.en)} <Status status={form.essay.status} /></dd></div>
        {form.files?.length ? <div><dt>{t("파일 형식", "File types")}</dt><dd>{form.files.join(" · ")}</dd></div> : null}
      </dl>
      {form.notes.length > 0 && (
        <ul className="site-form-notes">
          {form.notes.map(note => <li key={note.ko}>{t(note.ko, note.en)} <Status status={note.status} /></li>)}
        </ul>
      )}
      <p className="site-form-source">
        {form.sources.length ? (
          <>
            {t("출처: ", "Source: ")}
            {form.sources.map(source => (
              <a key={source.url} className="text-action" href={source.url} target="_blank" rel="noopener noreferrer">
                {source.title}<ExternalLink size={13} aria-hidden="true" />
              </a>
            ))}
            {form.checked && t(` · ${form.checked} 확인`, ` · checked ${form.checked}`)}
          </>
        ) : t("아직 공식 문서로 확인하지 않은 기본값이에요.", "These are defaults we haven't checked against official docs yet.")}
        {" "}{t("지원서 화면이나 공고에 적힌 기준이 있으면 그 기준을 따라요.", "When the form or posting states its own rule, that rule wins.")}
      </p>
    </details>
  );
}
