"use client";

import Link from "next/link";

import { LandingHeader } from "@/components/landing/header";
import { useCopy } from "@/components/display-preferences";
import { BUSINESS, businessReady } from "@/lib/business";
import { SUPPORT_EMAIL } from "@/lib/help-mail";
import { PRICING_FAQ } from "./plan-copy";
import { PlanCards } from "./plan-cards";

/** 사업자 정보 줄(전자상거래법). 등록 전에는 안내만. */
function BusinessInfo() {
  const t = useCopy();
  const terms = <Link href="/settings/terms">{t("이용약관", "Terms")}</Link>;
  const privacy = <Link href="/settings/privacy">{t("개인정보처리방침", "Privacy")}</Link>;
  const mail = <a href={"mailto:" + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>;
  if (!businessReady()) {
    return (
      <address className="pricing-business">
        <p>{t("intro | 사업자 정보는 사업자등록과 통신판매업 신고를 마친 뒤 이곳에 표시해요", "intro | Business details will appear here once registration is complete")}</p>
        <p>{terms} | {privacy} | {t("고객센터", "Support")}: {mail}</p>
      </address>
    );
  }
  return (
    <address className="pricing-business">
      <p>{BUSINESS.name} | {t("사업자등록번호", "Business registration")} {BUSINESS.registration}{BUSINESS.owner && ` | ${t("대표", "CEO")} ${BUSINESS.owner}`}</p>
      <p>{t("통신판매업 신고", "Mail-order registration")}: {BUSINESS.mailOrder}{BUSINESS.hosting && ` | ${t("호스팅 제공자", "Hosting")}: ${BUSINESS.hosting}`} | {terms} | {privacy}</p>
      <p>{BUSINESS.address && `${t("주소", "Address")}: ${BUSINESS.address} | `}{BUSINESS.phone && `${t("대표전화", "Phone")}: ${BUSINESS.phone} | `}{mail}</p>
    </address>
  );
}

export function PricingPage() {
  const t = useCopy();
  return (
    <div className="landing pricing" lang={t("ko", "en")}>
      <a className="skip-link" href="#main">{t("본문으로 이동", "Skip to content")}</a>
      <LandingHeader />
      <main id="main">
        <h1 className="pricing-title">{t("취업 준비에 맞춰 고르는 플랜", "Plans for every stage of your job search")}</h1>
        <PlanCards />

        <div className="pricing-notes">
          <p>*<a href="#pricing-faq">{t("사용량 제한이 적용돼요.", "Usage limits apply.")}</a>{" "}
            {t("Free는 AI를 하루 5회, Lite·Frontier는 시간당 60회·하루 300회까지 쓸 수 있어요. 실패한 요청은 세지 않아요.",
              "Free includes 5 AI requests a day; Lite and Frontier allow 60 an hour and 300 a day. Failed requests don't count.")}</p>
          <p>{t("가격과 플랜은 바뀔 수 있으며, 바뀌기 전에 메일로 미리 알려 드려요.", "Prices and plans may change; we'll email you before they do.")}</p>
          <p>{t("결제 후 7일 안에 유료 AI를 쓰지 않았다면 전액 환불돼요.", "Get a full refund within 7 days if you haven't used paid AI.")}</p>
        </div>

        <section id="pricing-faq" className="pricing-faq" aria-labelledby="faq-title">
          <h2 id="faq-title">{t("자주 묻는 질문", "Questions")}</h2>
          {PRICING_FAQ.map(item => (
            <details key={item.q[0]}>
              <summary>{t(...item.q)}</summary>
              <p>{t(...item.a)}</p>
            </details>
          ))}
        </section>

        <BusinessInfo />
      </main>
    </div>
  );
}
