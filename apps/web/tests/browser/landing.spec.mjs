import { expect, test } from "@playwright/test";

// 랜딩 머리의 계정 버튼: 로그인 전에는 "로그인 · 회원가입" 하나만, 로그인한 뒤에는 "계정"과 "내 이력서".
// "채용 양식에 작성" 탭은 랜딩 머리에서 뺐다(작업실 안의 탭은 그대로).
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};

async function mockSession(page, session) {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify(session),
  }));
}

test("로그인 전: 머리에는 로그인 · 회원가입 버튼만 있고 채용 양식에 작성 탭은 없다", async ({page}) => {
  await mockSession(page, {status:401, data:{}, meta:{is_authenticated:false}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveAttribute("href", "/auth/login");
  await expect(header.getByRole("link", {name:"내 이력서", exact:true})).toHaveCount(0);
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveCount(0);
  await expect(header.getByRole("link", {name:"채용 양식에 작성"})).toHaveCount(0);
});

test("로그인 서버에 연결할 수 없을 때도 로그인 · 회원가입 버튼을 보여 준다", async ({page}) => {
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveAttribute("href", "/auth/login");
  await expect(header.getByRole("link", {name:"내 이력서", exact:true})).toHaveCount(0);
});

test("로그인 뒤: 머리에는 계정과 내 이력서 버튼이 있다", async ({page}) => {
  await mockSession(page, {status:200, data:{user}, meta:{is_authenticated:true}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"내 이력서", exact:true})).toHaveAttribute("href", "/dashboard");
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveAttribute("href", "/settings/account");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveCount(0);
});

test("랜딩 푸터: 고객센터 링크는 /help로 가고 옛 FAQ 앵커 링크는 없다", async ({page}) => {
  await page.goto("/");
  const footer = page.locator("footer.landing-footer");
  await expect(footer.getByRole("link", {name:"고객센터", exact:true})).toHaveAttribute("href", "/help");
  await expect(footer.locator('a[href="/guide#faq"]')).toHaveCount(0);
});
