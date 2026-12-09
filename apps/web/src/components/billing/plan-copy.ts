import type { PlanId } from "@/lib/billing";

type Copy = [ko: string, en: string];

/** 요금제 카드에 적는 내용. 숫자는 plans.json과 맞춘다(Free 하루 5회, Lite·Frontier 시간당 60·하루 300, Frontier 월 100). */
export const PLAN_COPY: Record<PlanId, { tagline: Copy; features: Copy[]; fine?: Copy }> = {
  free: {
    tagline: ["이력서를 한 번 쓰고 지원서마다 채우는 기본 도구", "The core tools to write once and fill every form"],
    features: [
      ["이력서·경험 보관함·지원서 작성 무제한", "Unlimited résumé, library and applications"],
      ["글자수·바이트 계산과 지원서 자동 채우기", "Character and byte counts, form autofill"],
      ["AI 하루 5회(초안·피드백·번역·추천 합산)", "AI 5 times a day (drafts, feedback, translation, picks)"],
      ["기본 AI 모델", "Standard AI model"],
      ["계정에 암호화 저장, 여러 기기에서 이어 쓰기", "Encrypted account storage across devices"],
    ],
  },
  lite: {
    tagline: ["지원 시즌에 AI를 마음껏 쓰는 요금제", "For application season, with plenty of AI"],
    features: [
      ["Free의 모든 기능", "Everything in Free"],
      ["AI 시간당 60회, 하루 300회", "AI up to 60 an hour, 300 a day"],
      ["고급 AI 모델로 초안·피드백·번역·추천", "Advanced AI model for drafts, feedback, translation and picks"],
      ["일본어·영문 이력서 변환도 같은 한도로", "Japanese and English résumé translation within the same limits"],
      ["결제 후 7일 안, 유료 AI를 쓰지 않았으면 전액 환불", "Full refund within 7 days if you haven't used paid AI"],
    ],
  },
  frontier: {
    tagline: ["중요한 지원서를 최상위 모델로 다듬는 요금제", "Polish the applications that matter with the top model"],
    features: [
      ["Lite의 모든 기능", "Everything in Lite"],
      ["최상위 AI 모델로 초안·피드백 월 100회", "Top-tier AI model for drafts and feedback, 100 a month"],
      ["100회를 넘으면 고급 모델로 이어서 작성", "Keeps going on the advanced model after 100"],
      ["7일 무료 체험: 최상위 작업 10회, 카드 등록 없음", "7-day free trial: 10 top-tier tasks, no card needed"],
    ],
    fine: ["체험이 끝나도 자동으로 결제되지 않아요.", "The trial never turns into a charge on its own."],
  },
};

export const COMPARISON: { label: Copy; values: Record<PlanId, Copy> }[] = [
  {
    label: ["AI 사용 횟수", "AI requests"],
    values: {
      free: ["하루 5회", "5 a day"],
      lite: ["시간당 60회 · 하루 300회", "60 an hour · 300 a day"],
      frontier: ["시간당 60회 · 하루 300회", "60 an hour · 300 a day"],
    },
  },
  {
    label: ["AI 모델", "AI model"],
    values: {
      free: ["기본", "Standard"],
      lite: ["고급", "Advanced"],
      frontier: ["최상위(초안·피드백 월 100회) + 고급", "Top tier (100 drafts/feedback a month) + advanced"],
    },
  },
  {
    label: ["이력서·보관함·지원서", "Résumé, library, applications"],
    values: { free: ["무제한", "Unlimited"], lite: ["무제한", "Unlimited"], frontier: ["무제한", "Unlimited"] },
  },
  {
    label: ["지원서 자동 채우기", "Form autofill"],
    values: { free: ["포함", "Included"], lite: ["포함", "Included"], frontier: ["포함", "Included"] },
  },
  {
    label: ["무료 체험", "Free trial"],
    values: { free: ["—", "—"], lite: ["—", "—"], frontier: ["7일 · 최상위 10회", "7 days · 10 top-tier tasks"] },
  },
  {
    label: ["환불", "Refunds"],
    values: {
      free: ["—", "—"],
      lite: ["7일 안 유료 AI 미사용 시 전액", "Full within 7 days if paid AI unused"],
      frontier: ["7일 안 유료 AI 미사용 시 전액", "Full within 7 days if paid AI unused"],
    },
  },
];

export const PRICING_FAQ: { q: Copy; a: Copy }[] = [
  {
    q: ["어떤 결제 수단을 쓸 수 있나요?", "Which payment methods can I use?"],
    a: [
      "토스페이먼츠 결제창에서 신용·체크카드와 간편결제(토스페이·네이버페이·카카오페이·페이코 등)로 결제해요. 자동 갱신은 카드로만 등록할 수 있어요. 카드 번호는 결제창에만 입력하고 intro 서버는 받지 않아요.",
      "Pay in the Toss Payments window with a credit or debit card or an easy-pay app (Toss Pay, Naver Pay, Kakao Pay, PAYCO and more). Auto-renewal needs a card. Card numbers go into the payment window only; intro's servers never receive them.",
    ],
  },
  {
    q: ["한 번 결제와 자동 갱신은 무엇이 다른가요?", "What's the difference between one-time and auto-renewal?"],
    a: [
      "한 번 결제는 1개월 또는 3개월 이용권이라 기간이 끝나면 Free로 돌아가요. 자동 갱신은 등록한 카드로 기간마다 결제하고, 결제 7일 전에 메일로 알려 드려요. 설정 › 구독·사용량에서 언제든 끌 수 있어요.",
      "A one-time payment buys 1 or 3 months and returns you to Free when it ends. Auto-renewal charges your card each period and emails you 7 days before. Turn it off anytime under Settings › Plan & usage.",
    ],
  },
  {
    q: ["환불은 어떻게 되나요?", "How do refunds work?"],
    a: [
      "결제 후 7일 안이고 그 뒤로 유료 AI(고급·최상위 모델)를 쓰지 않았다면 전액 돌려드려요. 3개월 결제는 시작된 달을 월 정가로 빼고 남은 금액을 돌려드려요. 월 결제는 그 밖에는 환불되지 않지만, 자동 갱신을 끄면 다음 결제가 없어요.",
      "Within 7 days of paying, and if you haven't used paid AI since, you get a full refund. For 3-month plans we refund what's left after charging each started month at the monthly price. Monthly payments aren't otherwise refunded, but turning off auto-renewal stops the next charge.",
    ],
  },
  {
    q: ["왜 휴대폰 본인확인을 하나요?", "Why is phone verification required?"],
    a: [
      "처음 결제하거나 체험을 시작할 때 한 번만 해요. 한 사람이 체험을 여러 번 받지 않게 하고, 만 19세 미만 결제를 막기 위해서예요. 이름과 번호는 저장하지 않고 확인 시각·출생 연도와 식별값의 해시만 보관해요.",
      "Only once, before your first payment or trial. It keeps trials to one per person and blocks payments by anyone under 19. We don't store your name or number—only when you verified, your birth year and a hash of the identifier.",
    ],
  },
  {
    q: ["가격에 부가세가 포함돼 있나요?", "Do prices include VAT?"],
    a: ["네. 표시한 가격은 부가세를 포함한 금액이에요.", "Yes. All prices include Korean VAT."],
  },
];
