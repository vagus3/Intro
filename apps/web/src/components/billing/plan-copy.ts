import type { PlanId } from "@/lib/billing";

type Copy = [ko: string, en: string];

/**
 * 요금제 카드 문구. 숫자는 plans.json과 맞춘다(Free 하루 5회, Lite·Frontier 시간당 60·하루 300, Frontier 월 100).
 * 별표(*)는 카드 아래 '사용량 제한' 안내와 이어진다.
 */
export const PLAN_COPY: Record<PlanId, { tagline: Copy; heading: Copy; features: Copy[] }> = {
  free: {
    tagline: ["이력서 작성과 지원서 자동 작성", "Write once, fill every form"],
    heading: ["기본으로 쓸 수 있는 기능:", "What's included:"],
    features: [
      ["이력서·경험 보관함·지원서 작성", "Résumé, experience library and applications"],
      ["글자수·바이트 계산과 지원서 자동 작성", "Character counts and form autofill"],
      ["AI 하루 5회*", "AI 5 times a day*"],
      ["계정에 암호화 저장", "Encrypted account storage"],
    ],
  },
  lite: {
    tagline: ["지원 시즌에 넉넉한 AI", "Plenty of AI for application season"],
    heading: ["Free의 모든 기능과 더불어:", "Everything in Free, plus:"],
    features: [
      ["AI 시간당 60회·하루 300회*", "AI up to 60 an hour, 300 a day*"],
      ["고급 AI 모델로 초안·피드백·번역·추천", "Advanced AI for drafts, feedback, translation and picks"],
      ["일본어·영문 이력서 AI 변환", "AI translation of your résumé into Japanese and English"],
      ["결제 후 7일 안, 유료 AI를 쓰지 않았으면 전액 환불", "Full refund within 7 days if you haven't used paid AI"],
    ],
  },
  frontier: {
    tagline: ["중요한 지원서를 최상위 모델로", "The top model for the applications that matter"],
    heading: ["Lite의 모든 기능과 더불어:", "Everything in Lite, plus:"],
    features: [
      ["최상위 AI 모델로 초안·피드백 월 100회*", "Top-tier AI for drafts and feedback, 100 a month*"],
      ["100회를 넘으면 고급 모델로 이어서 작성", "Keeps going on the advanced model after 100"],
      ["카드 등록 없는 7일 무료 체험", "7-day free trial, no card needed"],
    ],
  },
};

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
    q: ["친구를 초대하면 무엇을 받나요?", "What do I get for inviting friends?"],
    a: [
      "본인확인을 마친 회원은 설정 › 구독·사용량에서 초대 링크를 받아요. 친구가 그 링크로 가입하고(가입 후 7일 안에 초대 코드 입력) 휴대폰 본인확인을 마치면 초대한 회원에게 7일이 더해져요. 체험이 끝났으면 Frontier를 다시 7일 쓰고, 체험 중이면 체험이, 유료 이용 중이면 지금 요금제 기간이 7일 늘어요. 처음 intro에 가입한 분만 초대로 셀 수 있고, 한 사람은 한 번만 세요.",
      "Verified members get an invite link under Settings › Plan & usage. When a friend signs up with it (entering the code within 7 days of joining) and verifies their phone, you get 7 more days: 7 days of Frontier after your trial, a longer trial, or a longer paid period. Only people new to intro count, and each person counts once.",
    ],
  },
  {
    q: ["왜 휴대폰 본인확인을 하나요?", "Why is phone verification required?"],
    a: [
      "처음 결제하거나 체험을 시작할 때 한 번만 해요. 한 사람이 체험을 여러 번 받지 않게 하고, 만 19세 미만 결제를 막기 위해서예요. 이름과 번호는 저장하지 않고 확인 시각·출생 연도와 식별값의 해시만 보관해요.",
      "Only once, before your first payment or trial. It keeps trials to one per person and blocks payments by anyone under 19. We don't store your name or number—only when you verified, your birth year and a hash of the identifier.",
    ],
  },
];
