import { expect, test } from "@playwright/test";

// 요금제·결제·구독 화면. 세션과 결제 API는 페이지 안에서 흉내 낸다(실제 결제·DB 없이).
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const signedIn = {status:200, data:{user}, meta:{is_authenticated:true}};
const signedOut = {status:401, data:{}, meta:{is_authenticated:false}};
const json = body => ({status:200, contentType:"application/json", body:JSON.stringify(body)});

const usage = {today:0, daily_limit:5, hour:0, hourly_limit:0, frontier_used:0, frontier_limit:0, month:0};
const freeMe = {
  plan:"free", plan_name:"Free", status:"free", trial:false, trial_used:false, period:null, period_start:null, period_end:null,
  auto_renew:false, card:null, next_payment:null, usage, identity:{verified:false, verified_at:null, adult:null}, enforced:true,
};
const liteMe = {
  ...freeMe, plan:"lite", plan_name:"Lite", status:"active", period:"month", period_start:"2026-12-09T10:00:00+09:00",
  period_end:"2027-01-08T10:00:00+09:00", usage:{...usage, today:3, daily_limit:300, hour:3, hourly_limit:60, month:3},
  identity:{verified:true, verified_at:"2026-12-09T09:59:00+09:00", adult:true},
};
const enabled = {enabled:true, provider:"fake", identity_required:true, identity_provider:"fake", trial_available:true, client_keys:{payment:"", billing:""}};

async function mock(page, {session = signedIn, config = enabled, me = freeMe} = {}) {
  const state = {me, calls:[], payments:[]};
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json(session)));
  await page.route("**/api/v1/billing/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/billing", "");
    const body = request.method() === "POST" ? request.postDataJSON() : null;
    state.calls.push({path, body});
    if (path === "/config") return config ? route.fulfill(json(config)) : route.fulfill({status:502, body:"bad gateway"});
    if (path === "/me") return route.fulfill(json(state.me));
    if (path === "/payments") return route.fulfill(json(state.payments));
    if (path === "/refund-quote") return route.fulfill(json({amount:9900, reason:"unused_within_7_days", message:"결제 후 7일 안이고 유료 기능을 쓰지 않아 전액 돌려드려요.", order_id:"intro-1"}));
    if (path === "/identity/start") return route.fulfill(json({tx_id:"fake-abc", auth_url:"", provider:"fake"}));
    if (path === "/identity/complete") {
      state.me = {...state.me, identity:{verified:true, verified_at:"2026-12-09T09:59:00+09:00", adult:true}};
      return route.fulfill(json(state.me.identity));
    }
    if (path === "/orders") return route.fulfill(json({order_id:"intro-0193abc", order_name:"intro Lite 1개월", amount:9900, customer_key:"ck-random"}));
    if (path === "/orders/confirm") {
      const payment = {order_id:body.order_id, kind:"one_time", plan:"lite", period:"month", amount:body.amount, refunded_amount:0, status:"done",
        method:"간편결제", easy_pay_provider:"카카오페이", approved_at:"2026-12-09T10:00:00+09:00", receipt_url:"https://example.invalid/r",
        period_start:liteMe.period_start, period_end:liteMe.period_end, created_at:"2026-12-09T10:00:00+09:00"};
      state.me = liteMe; state.payments = [payment];
      return route.fulfill(json({payment, me:liteMe}));
    }
    return route.fulfill({status:404, contentType:"application/json", body:JSON.stringify({detail:"not mocked"})});
  });
  return state;
}

test("요금제: 가운데 모인 카드 3장(아이콘·가격·버튼·목록), 기간 전환, 결제를 켜기 전에는 '결제 준비 중'", async ({page}) => {
  await mock(page, {session:signedOut, config:null});
  await page.goto("/pricing");
  const cards = page.locator(".plan-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText("Free");
  await expect(cards.nth(1)).toContainText("9,900원 / 월");
  await expect(cards.nth(1)).toContainText("Free의 모든 기능과 더불어:");
  await expect(cards.nth(2)).toContainText("19,900원 / 월");
  await expect(cards.nth(2)).toContainText("Lite의 모든 기능과 더불어:");
  await expect(page.getByRole("status")).toContainText("결제를 준비하고 있어요");
  await expect(cards.nth(1).getByRole("button", {name:"결제 준비 중"})).toBeDisabled();
  await page.getByRole("radio", {name:/3개월/}).click();
  await expect(cards.nth(1)).toContainText("8,300원 / 월");
  await expect(cards.nth(1)).toContainText("3개월 청구 금액: 24,900원");
  // 한 줄에 나란히, 가운데 정렬, 구분선(머리 아래) 높이가 같다
  const boxes = await Promise.all([0, 1, 2].map(i => cards.nth(i).boundingBox()));
  expect(new Set(boxes.map(box => Math.round(box.y))).size).toBe(1);
  expect(boxes.every(box => box.width <= 370)).toBe(true);
  const left = boxes[0].x, right = page.viewportSize().width - (boxes[2].x + boxes[2].width);
  expect(Math.abs(left - right)).toBeLessThan(4);
  const heads = await Promise.all([0, 1, 2].map(i => cards.nth(i).locator(".plan-head").boundingBox()));
  expect(new Set(heads.map(box => Math.round(box.height))).size).toBe(1);
});

test("요금제: 색은 시스템 설정의 배경색을 따른다(쿨 그레이)", async ({page}) => {
  await mock(page, {session:signedOut, config:null});
  await page.addInitScript(() => localStorage.setItem("intro.display.coolBackground", "1"));
  await page.goto("/pricing");
  await expect(page.locator(".pricing")).toHaveCSS("background-color", "rgb(237, 241, 247)");
  await expect(page.locator(".plan-card").first()).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("요금제: 결제를 켜면 결제·체험 링크, 로그인한 회원의 Free 카드는 '현재 플랜'", async ({page}) => {
  await mock(page);
  await page.goto("/pricing");
  await expect(page.getByRole("link", {name:"Lite 플랜 시작하기"})).toHaveAttribute("href", "/checkout?plan=lite&period=month");
  await expect(page.getByRole("link", {name:"카드 없이 7일 체험하기"})).toHaveAttribute("href", "/checkout?plan=frontier&mode=trial");
  await expect(page.locator(".plan-card").first().getByRole("button", {name:"현재 플랜"})).toBeDisabled();
});

test("요금제: 이용 중인 등급 카드는 '플랜 유지하기'", async ({page}) => {
  await mock(page, {me:liteMe});
  await page.goto("/pricing");
  await expect(page.getByRole("link", {name:"Lite 플랜 유지하기"})).toHaveAttribute("href", "/settings/billing");
  await expect(page.getByRole("link", {name:"Frontier 플랜 시작하기"})).toBeVisible();
});

test("결제: 본인확인 → 동의 → 테스트 결제창(카카오페이) → 승인 → 구독·사용량", async ({page}) => {
  const state = await mock(page);
  await page.goto("/checkout?plan=lite&period=month");
  await expect(page.getByRole("heading", {name:"Lite 결제"})).toBeVisible();
  await expect(page.locator(".checkout-total")).toContainText("9,900원");
  const agree = page.getByRole("checkbox");
  await expect(agree).toBeDisabled(); // 본인확인 전에는 동의·결제를 막는다
  await page.getByRole("button", {name:"본인확인 하기"}).click();
  await page.getByRole("button", {name:"성인으로 확인"}).click();
  await expect(page.getByText("본인확인을 마쳤어요.")).toBeVisible();
  await agree.check();
  await page.getByRole("button", {name:"결제 수단 고르기"}).click();
  await page.getByText("카카오페이", {exact:true}).click();
  await page.getByRole("button", {name:"9,900원 결제 성공"}).click();
  await expect(page.getByRole("heading", {name:"Lite을(를) 시작했어요"})).toBeVisible();
  const confirm = state.calls.find(call => call.path === "/orders/confirm").body;
  expect(confirm).toMatchObject({order_id:"intro-0193abc", amount:9900});
  expect(confirm.payment_key).toMatch(/^fake_kakaopay_[0-9a-f]{16}$/);
  await expect(page).toHaveURL(/\/checkout\/success\/?$/); // 결제 키는 주소에서 지운다

  await page.getByRole("link", {name:"구독·사용량 보기"}).click();
  await expect(page.getByRole("heading", {name:"구독·사용량"})).toBeVisible();
  await expect(page.locator(".billing-plan h3")).toContainText("Lite");
  await expect(page.getByRole("meter", {name:"오늘"})).toHaveAttribute("aria-valuemax", "300");
  await expect(page.locator(".payment-table")).toContainText("카카오페이");
  await expect(page.locator(".account-link .plan-badge")).toHaveText("Lite");
});

test("결제 실패 화면은 승인을 부르지 않고 다시 시도로 안내", async ({page}) => {
  const state = await mock(page);
  await page.goto("/checkout/fail?code=PAY_PROCESS_CANCELED&message=%EC%B7%A8%EC%86%8C&plan=frontier&period=quarter");
  await expect(page.getByRole("heading", {name:"결제를 취소했어요"})).toBeVisible();
  await expect(page.getByRole("link", {name:"다시 시도"})).toHaveAttribute("href", "/checkout?plan=frontier&period=quarter");
  expect(state.calls.filter(call => call.path.startsWith("/orders"))).toEqual([]);
});

test("구독·사용량: 서버가 없어도 사이드바 계정에는 Free 배지", async ({page}) => {
  await mock(page, {config:null});
  await page.route("**/api/v1/billing/me", route => route.fulfill({status:502, body:"down"}));
  await page.goto("/settings/billing");
  await expect(page.locator(".account-link .plan-badge")).toHaveText("Free");
});
