import { expect, test } from "@playwright/test";

// 친구 초대: 설정의 초대 링크·코드 입력, 초대 링크로 가입, 소셜 가입에서 돌아온 뒤, 체험 화면.
// 세션·결제·가입 API는 페이지 안에서 흉내 낸다(실제 결제·DB 없이).
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const signedIn = {status:200, data:{user}, meta:{is_authenticated:true}};
const signedOut = {status:401, data:{flows:[]}, meta:{is_authenticated:false}};
const json = body => ({status:200, contentType:"application/json", body:JSON.stringify(body)});
const fail = (status, code, detail) => ({status, contentType:"application/json", body:JSON.stringify({detail, code})});

const usage = {today:0, daily_limit:5, hour:0, hourly_limit:0, frontier_used:0, frontier_limit:0, month:0};
const verified = {verified:true, verified_at:"2026-12-01T09:59:00+09:00", adult:true};
const freeMe = {
  plan:"free", plan_name:"Free", status:"free", trial:false, trial_used:false, period:null, period_start:null, period_end:null,
  auto_renew:false, card:null, next_payment:null, usage, identity:{verified:false, verified_at:null, adult:null}, enforced:true,
};
const afterTrial = {...freeMe, trial_used:true, identity:verified};
const enabled = {enabled:true, provider:"fake", identity_required:true, identity_provider:"fake", trial_available:true, client_keys:{payment:"", billing:""}};
const referral = {
  available:true, code:null, reward_days:7, redeem_days:7, invited:0, rewarded:0, pending:0, earned_days:0, bonus_days:0,
  redeemed:null, can_redeem:false, redeem_until:null,
};
const authConfig = {status:200, data:{account:{is_open_for_signup:true, login_by_code_enabled:true}, socialaccount:{providers:[]}, mfa:{supported_types:[]}}};

async function mock(page, {session = signedIn, config = enabled, me = freeMe, ref = referral, redeem} = {}) {
  const state = {me, referral:ref, calls:[]};
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json(session)));
  await page.route("**/_allauth/browser/v1/config", route => route.fulfill(json(authConfig)));
  await page.route("**/api/v1/billing/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/billing", "");
    const body = request.method() === "POST" ? request.postDataJSON() : null;
    state.calls.push({path, body});
    if (path === "/config") return route.fulfill(json(config));
    if (path === "/me") return route.fulfill(json(state.me));
    if (path === "/payments") return route.fulfill(json([]));
    if (path === "/refund-quote") return route.fulfill(json({amount:0, reason:"no_payment", message:"", order_id:null}));
    if (path === "/referral") return route.fulfill(json(state.referral));
    if (path === "/referral/redeem") {
      const refused = redeem?.(body.code);
      if (refused) return route.fulfill(refused);
      state.referral = {...state.referral, can_redeem:false, redeem_until:null,
        redeemed:{code:body.code, status:"pending", redeemed_at:"2026-12-10T10:00:00+09:00"}};
      return route.fulfill(json(state.referral));
    }
    return route.fulfill({status:404, contentType:"application/json", body:JSON.stringify({detail:"not mocked"})});
  });
  return state;
}

const redeemed = state => state.calls.filter(call => call.path === "/referral/redeem").map(call => call.body.code);

test("체험이 끝난 회원: 상태 줄의 안내 → 친구 초대, 초대 링크 복사, 초대 현황", async ({page, context}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mock(page, {me:afterTrial, ref:{...referral, code:"ABCDEFGH", invited:3, rewarded:2, pending:1, earned_days:14}});
  await page.goto("/settings/billing");
  await expect(page.locator(".billing-plan p")).toContainText("체험이 끝나 무료로 쓰는 중이에요. 친구를 초대하면 Frontier를 7일 더 쓸 수 있어요.");
  await page.getByRole("link", {name:"친구 초대하고 7일 더"}).click();
  await expect(page).toHaveURL(/#invite$/);
  const section = page.locator("#invite");
  await expect(section.getByRole("heading", {name:"친구 초대", exact:true})).toBeVisible();
  await expect(section.locator("code")).toHaveText("ABCD-EFGH");
  await expect(section).toContainText("초대한 친구 3명 · 받은 기간 14일 · 본인확인을 기다리는 친구 1명");
  await section.getByRole("button", {name:"초대 링크 복사"}).click();
  await expect(section.getByRole("button", {name:"링크를 복사했어요"})).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^http:\/\/127\.0\.0\.1:3105\/auth\/signup\?invite=ABCDEFGH$/);
  await expect(section.getByRole("textbox")).toHaveCount(0); // 가입한 지 오래된 회원은 코드를 입력하지 않는다
});

test("새 회원: 초대 링크로 온 코드를 설정에서 입력하고, 틀린 코드는 서버 안내를 보여 준다", async ({page}) => {
  const state = await mock(page, {
    ref:{...referral, can_redeem:true, redeem_until:"2026-12-17T10:00:00+09:00"},
    redeem:code => code === "ABCDEFGH" ? null : fail(404, "referral_invalid", "없는 초대 코드예요. 다시 확인하세요."),
  });
  await page.goto("/settings/billing?invite=abcd-efgh#invite");
  const section = page.locator("#invite");
  await expect(section).toContainText("본인확인을 마치면 초대 링크가 생겨요");
  const input = section.getByRole("textbox", {name:"초대 코드"});
  await expect(input).toHaveValue("ABCD-EFGH");
  await expect(section).toContainText("받은 초대 코드를 넣어 두었어요");
  await expect(section).toContainText("(2026년 12월 17일까지)");
  await input.fill("wxyz-2345");
  await section.getByRole("button", {name:"입력"}).click();
  await expect(section.getByRole("alert")).toHaveText("없는 초대 코드예요. 다시 확인하세요.");
  await input.fill("abcd efgh");
  await section.getByRole("button", {name:"입력"}).click();
  await expect(section).toContainText("초대 코드 ABCD-EFGH를 입력했어요");
  await expect(section).toContainText("휴대폰 본인확인을 마치면 초대한 친구가 7일을 받아요.");
  await expect(input).toHaveCount(0);
  expect(redeemed(state)).toEqual(["WXYZ2345", "ABCDEFGH"]);
});

test("초대 링크로 가입: 코드가 채워져 있고, 가입을 마치면 코드를 입력한 뒤 체험 화면으로 간다", async ({page}) => {
  const state = await mock(page, {session:signedOut});
  await page.route("**/_allauth/browser/v1/auth/signup", route => route.fulfill(json({status:401, data:{flows:[{id:"verify_email", is_pending:true}]}, meta:{is_authenticated:false}})));
  await page.route("**/_allauth/browser/v1/auth/email/verify", route => route.fulfill(json(signedIn)));
  await page.goto("/auth/signup?invite=wxyz-2345");
  await expect(page.locator(".auth-invite")).toContainText("친구가 intro에 초대했어요.");
  await expect(page.getByRole("textbox", {name:"초대 코드 (선택)"})).toHaveValue("WXYZ-2345");
  await page.getByRole("checkbox").check();
  await page.getByRole("textbox", {name:"이메일"}).fill("friend@example.com");
  await page.getByRole("button", {name:"확인 코드 받기"}).click();
  await page.getByRole("textbox", {name:"확인 코드"}).fill("ABCD-1234");
  await page.getByRole("button", {name:"가입 완료"}).click();
  await expect(page).toHaveURL(/\/checkout\?plan=frontier&mode=trial$/);
  expect(redeemed(state)).toEqual(["WXYZ2345"]);
  await expect(page.getByText("초대받아 가입했어요. 본인확인을 마치면 초대한 친구도 7일을 받아요.")).toBeVisible();
});

test("가입 화면: 초대 코드는 선택이고, 형식이 틀리면 가입 전에 알려 준다", async ({page}) => {
  await mock(page, {session:signedOut});
  await page.goto("/auth/signup");
  const invite = page.getByRole("textbox", {name:"초대 코드 (선택)"});
  await expect(invite).toHaveValue("");
  await expect(page.getByText("친구가 intro에 초대했어요.")).toHaveCount(0);
  await page.getByRole("checkbox").check();
  await page.getByRole("textbox", {name:"이메일"}).fill("friend@example.com");
  const send = page.getByRole("button", {name:"확인 코드 받기"});
  await expect(send).toBeEnabled();
  await invite.fill("ABC");
  await expect(page.getByText("초대 코드는 영문·숫자 8자예요(예: ABCD-EFGH).")).toBeVisible();
  await expect(invite).toHaveAttribute("aria-invalid", "true");
  await expect(send).toBeDisabled();
  await invite.fill("");
  await expect(send).toBeEnabled();
});

test("결제를 켜기 전에는 가입 화면에 초대 코드 칸이 없다", async ({page}) => {
  await mock(page, {session:signedOut, config:{...enabled, enabled:false, trial_available:false}});
  await page.goto("/auth/signup?invite=ABCDEFGH");
  await expect(page.getByRole("textbox", {name:"이메일"})).toBeVisible();
  await expect(page.getByRole("textbox", {name:"초대 코드 (선택)"})).toHaveCount(0);
});

test("소셜 가입에서 돌아오면 넣어 둔 초대 코드를 한 번 입력하고 체험 화면으로 간다", async ({page}) => {
  const state = await mock(page);
  await page.addInitScript(() => sessionStorage.setItem("intro.invite", JSON.stringify({code:"WXYZ2345", at:Date.now()})));
  await page.goto("/auth/login?from=social");
  await expect(page).toHaveURL(/\/checkout\?plan=frontier&mode=trial$/);
  expect(redeemed(state)).toEqual(["WXYZ2345"]);
  expect(await page.evaluate(() => sessionStorage.getItem("intro.invite"))).toBeNull();
});

test("이미 있던 계정으로 소셜 로그인하면 남은 초대 코드는 조용히 버린다", async ({page}) => {
  const state = await mock(page, {redeem:() => fail(409, "referral_expired", "초대 코드는 가입하고 7일 안에만 입력할 수 있어요.")});
  await page.addInitScript(() => sessionStorage.setItem("intro.invite", JSON.stringify({code:"WXYZ2345", at:Date.now()})));
  await page.goto("/auth/login?from=social&next=%2Fsettings%2Fbilling");
  await expect(page).toHaveURL(/\/settings\/billing$/);
  expect(redeemed(state)).toEqual(["WXYZ2345"]);
});

test("체험 전에 받은 초대 보상은 체험에 더해진다(14일, 최상위 작업 20회)", async ({page}) => {
  await mock(page, {me:{...freeMe, identity:verified}, ref:{...referral, code:"ABCDEFGH", invited:1, rewarded:1, earned_days:7, bonus_days:7}});
  await page.goto("/checkout?plan=frontier&mode=trial");
  await expect(page.getByRole("heading", {name:"Frontier 14일 체험"})).toBeVisible();
  await expect(page.locator(".checkout-panel")).toContainText("최상위 작업 20회가 들어 있어요.");
  await expect(page.getByText("친구 초대로 받은 7일이 더해져 14일 동안 써요.")).toBeVisible();
  await expect(page.locator(".checkout-summary dd").nth(1)).toHaveText("14일");
  await expect(page.getByText("14일 뒤 Free로 돌아가고 자동으로 결제되지 않는다는 것을 확인했어요.")).toBeVisible();
});
