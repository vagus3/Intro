import { expect, test } from "@playwright/test";

// 랜딩 '서비스 이용하러 가기' → 플랫폼 화면이 흐려지며 회원가입 안내 모달. 닫고 Free로 써도 되고, 강요하지 않는다.
// 세션·결제 설정은 페이지 안에서 흉내 낸다.
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const signedIn = {status:200, data:{user}, meta:{is_authenticated:true}};
const signedOut = {status:401, data:{flows:[]}, meta:{is_authenticated:false}};
const json = body => ({status:200, contentType:"application/json", body:JSON.stringify(body)});
const trialOn = {enabled:true, provider:"fake", identity_required:true, identity_provider:"fake", trial_available:true, client_keys:{payment:"", billing:""}};
const trialOff = {...trialOn, enabled:false, provider:"off", identity_required:false, identity_provider:"off", trial_available:false};

async function mock(page, {session = signedOut, config = trialOn} = {}) {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json(session)));
  await page.route("**/api/v1/billing/config", route => route.fulfill(json(config)));
}

const dialog = page => page.getByRole("dialog", {name:/무료로 이용해보세요/});

test("서비스 이용하러 가기 → 플랫폼 화면 위에 일주일 무료 안내, 가입 링크는 체험 결제로 이어진다", async ({page}) => {
  await mock(page);
  await page.goto("/");
  await page.locator("header.landing-nav").getByRole("link", {name:"서비스 이용하러 가기"}).click();
  await expect(page).toHaveURL(/\/dashboard\?welcome=1$/);
  const modal = dialog(page);
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading")).toHaveText("회원가입하고 일주일 무료로 이용해보세요!");
  await expect(modal).toContainText("카드 등록 없이");
  await expect(modal).toContainText("가입하지 않아도 Free로 바로 쓸 수 있어요(AI 하루 5회)");
  await expect(modal.getByRole("link", {name:"회원가입하고 일주일 무료 체험"}))
    .toHaveAttribute("href", "/auth/signup?next=%2Fcheckout%3Fplan%3Dfrontier%26mode%3Dtrial");
  await expect(modal.getByRole("link", {name:"로그인"})).toHaveAttribute("href", "/auth/login?next=/dashboard");
  // 모달이 떠 있는 동안 뒤의 플랫폼 화면은 모달 밖이라 눌리지 않는다(흐림은 ::backdrop)
  expect(await modal.evaluate(element => element.matches(":modal"))).toBe(true);
  // 기본 초점은 '나중에 할게요'(실수로 가입 쪽을 누르지 않게)
  await expect(modal.getByRole("button", {name:"나중에 할게요"})).toBeFocused();
});

test("나중에 할게요: 닫히고 주소의 표시가 지워지며, 플랫폼을 그대로 쓰고, 7일 동안 다시 안 뜬다", async ({page}) => {
  await mock(page);
  await page.goto("/dashboard?welcome=1");
  await dialog(page).getByRole("button", {name:"나중에 할게요"}).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", {name:/로그인 · 회원가입/})).toBeVisible(); // 사이드바의 로그인 입구는 그대로
  expect(await page.evaluate(() => Number(localStorage.getItem("intro.welcome")) > 0)).toBe(true);
  await page.goto("/dashboard?welcome=1");
  await page.waitForTimeout(600);
  await expect(dialog(page)).toHaveCount(0);
  // 7일이 지나면 다시 안내한다
  await page.evaluate(() => localStorage.setItem("intro.welcome", String(Date.now() - 8 * 24 * 3600 * 1000)));
  await page.goto("/dashboard?welcome=1");
  await expect(dialog(page)).toBeVisible();
});

test("닫기 버튼·Esc·바깥 클릭으로도 닫힌다", async ({page}) => {
  await mock(page);
  for (const how of ["button", "escape", "outside"]) {
    await page.goto("/icon.svg"); // 같은 출처에서 이전 반복의 '닫음' 기록을 지운다
    await page.evaluate(() => localStorage.removeItem("intro.welcome"));
    await page.goto("/dashboard?welcome=1");
    await expect(dialog(page)).toBeVisible();
    if (how === "button") await dialog(page).getByRole("button", {name:"닫기"}).click();
    else if (how === "escape") await page.keyboard.press("Escape");
    else await page.mouse.click(5, 5);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);
  }
});

test("체험을 열 수 없으면 일주일 무료를 약속하지 않고 계정 보관만 안내한다", async ({page}) => {
  await mock(page, {config:trialOff});
  await page.goto("/dashboard?welcome=1");
  const modal = page.getByRole("dialog", {name:/이어서 쓰세요/});
  await expect(modal).toBeVisible();
  await expect(modal).not.toContainText("무료");
  await expect(modal.getByRole("link", {name:"회원가입", exact:true})).toHaveAttribute("href", "/auth/signup");
  await modal.getByRole("button", {name:"나중에 할게요"}).click();
  await expect(modal).toHaveCount(0);
});

test("로그인한 사람·표시 없이 연 플랫폼·로그인 서버가 없을 때는 띄우지 않는다", async ({page}) => {
  await mock(page, {session:signedIn});
  await page.goto("/dashboard?welcome=1");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.unroute("**/_allauth/browser/v1/auth/session");
  await mock(page);
  await page.goto("/dashboard");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.unroute("**/_allauth/browser/v1/auth/session");
  await page.route("**/_allauth/browser/v1/auth/session", route => route.abort());
  await page.goto("/dashboard?welcome=1");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("휴대폰 폭에서도 모달이 화면 안에 들어오고 두 버튼이 보인다", async ({page}) => {
  await mock(page);
  await page.setViewportSize({width:360, height:640});
  await page.goto("/dashboard?welcome=1");
  const modal = dialog(page);
  await expect(modal).toBeVisible();
  const box = await modal.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  await expect(modal.getByRole("button", {name:"나중에 할게요"})).toBeVisible();
  await expect(modal.getByRole("link", {name:/무료 체험/})).toBeVisible();
});
