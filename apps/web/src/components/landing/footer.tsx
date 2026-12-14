"use client";

import { Mail } from "lucide-react";
import Link from "next/link";

import { useCopy } from "../display-preferences";
import { Wordmark } from "../wordmark";
import { BUSINESS, businessReady } from "@/lib/business";
import { SUPPORT_EMAIL } from "@/lib/help-mail";

/**
 * 랜딩·요금제 공통 푸터.
 * - 위 줄: 로고와 한 줄 소개, 자주 찾는 곳(사용 가이드·요금제·고객센터). 글자수 체험(#rules)은 위 기능 바로가기에,
 *   시스템 설정은 플랫폼 사이드바에 있으므로 두지 않는다.
 * - 아래 줄: 개인정보처리방침(굵게 구분)·이용약관, 문의 메일, 사업자 정보.
 * 사업자 정보(전자상거래법 제10조)는 business.ts를 채우면 첫 화면에도 나온다.
 * 채우기 전에는 요금제 화면에서만 '등록 후 표시' 안내를 보인다(pendingNotice).
 */
export function LandingFooter({ pendingNotice = false }: { pendingNotice?: boolean }) {
  const t = useCopy();
  return (
    <footer className="landing-footer" lang={t("ko", "en")}>
      <div className="footer-main wrap">
        <div className="footer-brand">
          <Link href="/" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={20} /></Link>
          <p>{t("이력서 · 자기소개서 작성 도구", "Résumé and cover letter workspace")}</p>
        </div>
        <nav aria-label={t("푸터 메뉴", "Footer menu")}>
          <Link href="/guide">{t("사용 가이드", "User guide")}</Link>
          <Link href="/pricing">{t("요금제", "Pricing")}</Link>
          <Link href="/help">{t("고객센터", "Help center")}</Link>
        </nav>
      </div>
      <div className="footer-legal wrap">
        <nav aria-label={t("약관 및 정책", "Terms and policies")}>
          <Link href="/settings/privacy" className="footer-privacy">{t("개인정보처리방침", "Privacy policy")}</Link>
          <Link href="/settings/terms">{t("이용약관", "Terms of use")}</Link>
        </nav>
        <address>
          <span>{t("문의·지원 양식 제안", "Questions and form requests")}</span>
          <a href={"mailto:" + SUPPORT_EMAIL}><Mail size={15} aria-hidden="true" />{SUPPORT_EMAIL}</a>
        </address>
        <BusinessLine pendingNotice={pendingNotice} />
      </div>
    </footer>
  );
}

/** 사업자 정보 한 줄. 비어 있는 항목은 빼고 ' | '로 잇는다. */
function BusinessLine({ pendingNotice }: { pendingNotice: boolean }) {
  const t = useCopy();
  if (!businessReady()) {
    if (!pendingNotice) return null;
    return (
      <p className="footer-business">
        {t("사업자 정보는 사업자등록과 통신판매업 신고를 마친 뒤 이곳에 표시해요", "Business details will appear here once registration is complete")}
      </p>
    );
  }
  const items = [
    BUSINESS.name,
    BUSINESS.owner && `${t("대표", "CEO")} ${BUSINESS.owner}`,
    `${t("사업자등록번호", "Business registration")} ${BUSINESS.registration}`,
    `${t("통신판매업 신고", "Mail-order registration")} ${BUSINESS.mailOrder}`,
    BUSINESS.address && `${t("주소", "Address")} ${BUSINESS.address}`,
    BUSINESS.phone && `${t("대표전화", "Phone")} ${BUSINESS.phone}`,
    BUSINESS.hosting && `${t("호스팅 제공자", "Hosting")} ${BUSINESS.hosting}`,
  ].filter(Boolean);
  return (
    <p className="footer-business">
      {items.join(" | ")}
      {BUSINESS.infoPage && (
        <>
          {" "}
          <a href={BUSINESS.infoPage} target="_blank" rel="noopener noreferrer">{t("사업자정보 확인", "Business details (FTC)")}</a>
        </>
      )}
    </p>
  );
}
