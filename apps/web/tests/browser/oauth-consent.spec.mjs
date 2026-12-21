import { expect, test } from "@playwright/test";

// 앱 연결 동의 화면: 로그인 요구, 읽기/쓰기 범위 선택, 허용·거절 뒤 앱으로 돌아가기. API는 페이지 안에서 흉내 낸다.
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const json = (body, status = 200) => ({status, contentType:"application/json", body:JSON.stringify(body)});
const authConfig = {status:200, data:{account:{is_open_for_signup:true, login_by_code_enabled:true}, socialaccount:{providers:[]}, mfa:{supported_types:[]}}};
const CH = "a".repeat(43);
const query = (extra = "") => `client_id=c1&redirect_uri=${encodeURIComponent("https://claude.ai/cb")}&response_type=code&code_challenge=${CH}&code_challenge_method=S256&state=st1${extra}`;

async function mock(page, {signedIn = true, reauth = false, known = true} = {}) {
  const state = {authorized:[]};
  await page.route("**/_allauth/browser/v1/auth/session", route => signedIn
    ? route.fulfill(json({status:200, data:{user}, meta:{is_authenticated:true}}))
    : route.fulfill(json({status:401, data:{flows:[]}, meta:{is_authenticated:false}}, 401)));
  await page.route("**/_allauth/browser/v1/config", route => route.fulfill(json(authConfig)));
  await page.route("**/api/v1/oauth/client**", route => known
    ? route.fulfill(json({client_id:"c1", name:"Claude", redirect_host:"claude.ai"}))
    : route.fulfill(json({detail:"not_found"}, 404)));
  await page.route("**/api/v1/oauth/authorize", route => {
    if (reauth) return route.fulfill(json({detail:"reauthentication_required"}, 401));
    state.authorized.push(route.request().postDataJSON());
    return route.fulfill(json({redirect_to:"https://claude.ai/cb?code=CODE123"}));
  });
  await page.route("https://claude.ai/**", route => route.fulfill({status:200, contentType:"text/html", body:"<p>app</p>"}));
  return state;
}

test("허용하면 읽기 범위만 담아 코드를 받고 state와 함께 앱으로 돌아간다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/oauth/authorize?" + query("&scope=resume:read%20bank:write"));
  await expect(page.getByTestId("oauth-app-name")).toHaveText("Claude");
  await expect(page.getByText(/claude\.ai로 돌아가요/)).toBeVisible();
  await expect(page.getByLabel(/^경험 보관함 수정 —/)).not.toBeChecked();
  await page.getByTestId("oauth-approve").click();
  await page.waitForURL("https://claude.ai/cb?code=CODE123&state=st1");
  expect(state.authorized).toEqual([{client_id:"c1", redirect_uri:"https://claude.ai/cb", scopes:["resume:read"], code_challenge:CH, resource:""}]);
});

test("쓰기 범위는 직접 체크해야 요청에 들어간다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/oauth/authorize?" + query("&scope=resume:read%20bank:write"));
  await page.getByLabel(/^경험 보관함 수정 —/).check();
  await page.getByTestId("oauth-approve").click();
  await page.waitForURL(/claude\.ai\/cb/);
  expect(state.authorized[0].scopes.sort()).toEqual(["bank:write", "resume:read"]);
});

test("거절하면 access_denied로 앱에 돌아간다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/oauth/authorize?" + query());
  await page.getByRole("button", {name:"거절"}).click();
  await page.waitForURL("https://claude.ai/cb?error=access_denied&state=st1");
  expect(state.authorized).toEqual([]);
});

test("최근 본인 확인이 없으면 확인 창을 띄운다", async ({page}) => {
  await mock(page, {reauth:true});
  await page.goto("/oauth/authorize?" + query());
  await page.getByTestId("oauth-approve").click();
  await expect(page.getByRole("dialog", {name:"본인 확인"})).toBeVisible();
});

test("등록되지 않은 앱이거나 규격이 틀린 요청은 앱으로 돌려보내지 않는다", async ({page}) => {
  await mock(page, {known:false});
  await page.goto("/oauth/authorize?" + query());
  await expect(page.getByText(/등록되지 않은 앱/)).toBeVisible();
  await page.goto("/oauth/authorize?client_id=c1");
  await expect(page.getByText(/연결 요청이 올바르지 않아요/)).toBeVisible();
});

test("로그인하지 않았으면 로그인 링크로 이 화면에 돌아오게 한다", async ({page}) => {
  await mock(page, {signedIn:false});
  await page.goto("/oauth/authorize?" + query());
  const link = page.getByRole("link", {name:"로그인"});
  await expect(link).toBeVisible();
  expect(decodeURIComponent((await link.getAttribute("href")).split("next=")[1])).toBe("/oauth/authorize?" + query());
});
