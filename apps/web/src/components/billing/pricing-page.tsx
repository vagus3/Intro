"use client";

import { CreditCard, Mail, RefreshCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { LandingHeader } from "@/components/landing/header";
import { useCopy } from "@/components/display-preferences";
import { Wordmark } from "@/components/wordmark";
import { PLANS } from "@/lib/billing";
import { SUPPORT_EMAIL } from "@/lib/help-mail";
import { COMPARISON, PRICING_FAQ } from "./plan-copy";
import { PlanCards } from "./plan-cards";

export function PricingPage() {
  const t = useCopy();
  return (
    <div className="landing pricing" lang={t("ko", "en")}>
      <a className="skip-link" href="#main">{t("본문으로 이동", "Skip to content")}</a>
      <LandingHeader />
      <main id="main">
        <section className="pricing-hero" aria-labelledby="pricing-title">
          <p className="product-label"><span className="label-rule" aria-hidden="true" />{t("요금제", "Pricing")}</p>
          <h1 id="pricing-title">{t("지원서 쓰는 만큼만 고르세요", "Pick the plan that fits your season")}</h1>
          <p>{t("이력서 작성과 자동 채우기는 언제나 무료예요. AI를 더 많이, 더 좋은 모델로 쓰고 싶을 때 바꾸세요.",
            "Writing your résumé and filling forms are always free. Upgrade when you want more AI, on better models.")}</p>
        </section>

        <PlanCards />

        <section className="pricing-assurance wrap" aria-label={t("결제 안내", "Payment notes")}>
          <div><CreditCard size={20} aria-hidden="true" />
            <p><strong>{t("카드·간편결제", "Cards and easy pay")}</strong>{t("토스페이먼츠 결제창에서 카드, 토스페이·네이버페이·카카오페이·페이코로 결제해요.", "Pay in the Toss Payments window by card, Toss Pay, Naver Pay, Kakao Pay or PAYCO.")}</p></div>
          <div><RefreshCcw size={20} aria-hidden="true" />
            <p><strong>{t("자동 갱신은 선택", "Auto-renewal is optional")}</strong>{t("결제 7일 전에 메일로 알려 드리고, 언제든 끌 수 있어요.", "We email you 7 days before each charge, and you can turn it off anytime.")}</p></div>
          <div><ShieldCheck size={20} aria-hidden="true" />
            <p><strong>{t("본인확인은 한 번", "Verify once")}</strong>{t("처음 결제할 때만 휴대폰으로 확인해요. 이름과 번호는 저장하지 않아요.", "Phone verification happens once, before your first payment. We don't keep your name or number.")}</p></div>
        </section>

        <section className="pricing-compare wrap" aria-labelledby="compare-title">
          <h2 id="compare-title">{t("요금제 비교", "Compare plans")}</h2>
          <div className="compare-scroll">
            <table>
              <thead>
                <tr><th scope="col"><span className="sr-only">{t("항목", "Feature")}</span></th>{PLANS.map(plan => <th key={plan.id} scope="col">{plan.name}</th>)}</tr>
              </thead>
              <tbody>
                {COMPARISON.map(row => (
                  <tr key={row.label[0]}>
                    <th scope="row">{t(...row.label)}</th>
                    {PLANS.map(plan => <td key={plan.id}>{t(...row.values[plan.id])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pricing-faq wrap" aria-labelledby="faq-title">
          <h2 id="faq-title">{t("자주 묻는 질문", "Questions")}</h2>
          {PRICING_FAQ.map(item => (
            <details key={item.q[0]}>
              <summary>{t(...item.q)}</summary>
              <p>{t(...item.a)}</p>
            </details>
          ))}
          <p className="pricing-terms">
            {t("결제 전에 ", "Before paying, read the ")}
            <Link href="/settings/terms">{t("이용약관", "terms of use")}</Link>
            {t("과 ", " and ")}
            <Link href="/settings/privacy">{t("개인정보처리방침", "privacy policy")}</Link>
            {t("을 확인하세요.", ".")}
          </p>
        </section>
      </main>
      <footer className="landing-footer wrap">
        <div><Link href="/" aria-label={t("intro 첫 화면", "intro home")}><Wordmark size={20} /></Link><p>{t("이력서 · 자기소개서 작성 도구", "Résumé and cover-letter workspace")}</p></div>
        <nav aria-label={t("푸터 메뉴", "Footer menu")}>
          <Link href="/guide">{t("사용 가이드", "User guide")}</Link>
          <Link href="/help">{t("고객센터", "Help center")}</Link>
          <Link href="/settings/terms">{t("이용약관", "Terms")}</Link>
          <Link href="/settings/privacy">{t("개인정보처리방침", "Privacy")}</Link>
        </nav>
        <address><small>{t("결제·환불 문의", "Billing questions")}</small><a href={"mailto:" + SUPPORT_EMAIL}><Mail size={16} aria-hidden="true" />{SUPPORT_EMAIL}</a></address>
      </footer>
    </div>
  );
}
