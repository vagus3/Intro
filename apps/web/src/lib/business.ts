/**
 * 랜딩·요금제 공통 푸터(components/landing/footer.tsx)에 표시할 사업자 정보
 * (전자상거래법 제10조: 상호, 대표자, 주소, 전화, 이메일, 사업자등록번호, 통신판매업 신고번호, 호스팅 제공자, 이용약관).
 * 사업자등록·통신판매업 신고를 마친 뒤 채운다. 채우면 첫 화면(랜딩) 푸터에도 바로 나온다.
 * 비어 있으면 요금제 화면만 '등록 후 표시' 안내를 보여 준다. 결제를 열기(INTRO_BILLING_PROVIDER=toss) 전에 채울 것.
 * infoPage: 공정거래위원회 사업자정보 공개페이지 주소(시행규칙 제7조 제2항: 첫 화면에 연결). 등록번호가 나온 뒤
 * 공정위 사이트에서 이 사업자 페이지 주소를 확인해 넣는다.
 */
export const BUSINESS = {
  name: "",
  owner: "",
  registration: "",
  mailOrder: "",
  address: "",
  phone: "",
  hosting: "",
  infoPage: "",
};

export const businessReady = () => Boolean(BUSINESS.name && BUSINESS.registration && BUSINESS.mailOrder);
