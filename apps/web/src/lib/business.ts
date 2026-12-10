/**
 * 결제 화면에 표시할 사업자 정보(전자상거래법 제10조: 상호, 대표자, 주소, 전화, 이메일, 사업자등록번호,
 * 통신판매업 신고번호, 호스팅 제공자, 이용약관). 사업자등록·통신판매업 신고를 마친 뒤 채운다.
 * 비어 있으면 요금제 화면은 '등록 후 표시' 안내만 보여 준다. 결제를 열기(INTRO_BILLING_PROVIDER=toss) 전에 채울 것.
 */
export const BUSINESS = {
  name: "",
  owner: "",
  registration: "",
  mailOrder: "",
  address: "",
  phone: "",
  hosting: "",
};

export const businessReady = () => Boolean(BUSINESS.name && BUSINESS.registration && BUSINESS.mailOrder);
