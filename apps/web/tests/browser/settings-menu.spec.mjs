import { expect, test } from "@playwright/test";

// 사이드바 '설정': 보안 센터·시스템 설정·사용 가이드·고객센터를 묶어 아래로 펼친다.
const SETTINGS = ["보안 센터", "시스템 설정", "사용 가이드", "고객센터"];

function sidebar(page) {
  const menu = page.getByRole("navigation", {name:"주 메뉴"});
  const toggle = menu.getByRole("button", {name:"설정"});
  const group = menu.getByRole("listitem").filter({has: page.getByRole("button", {name:"설정"})});
  return {menu, toggle, group};
}

test("사이드바: 설정을 누르면 아래로 네 메뉴가 펼쳐지고, 누르면 그 페이지로 간다", async ({page}) => {
  await page.goto("/dashboard", {waitUntil:"networkidle"});
  const {menu, toggle, group} = sidebar(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  for (const name of SETTINGS) await expect(menu.getByRole("link", {name, exact:true})).toBeHidden();
  // 왼쪽 아래 '내 기록의 저장 위치' 안내는 뺐다(같은 내용은 보안 센터·개인정보처리방침에 있음)
  await expect(page.getByText("내 기록의 저장 위치")).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(group.getByRole("link")).toHaveText(SETTINGS);
  await group.getByRole("link", {name:"보안 센터"}).click();
  await expect(page).toHaveURL(/\/settings\/security$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("link", {name:"보안 센터"})).toHaveAttribute("aria-current", "page");

  // 설정 밖으로 가면 다시 접힌다
  await menu.getByRole("link", {name:"이력서"}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("사이드바: 설정 안의 페이지로 바로 들어오면 펼친 채로 지금 페이지를 표시하고, 다시 누르면 접힌다", async ({page}) => {
  await page.goto("/help", {waitUntil:"networkidle"});
  const {menu, toggle} = sidebar(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("link", {name:"고객센터", exact:true})).toHaveAttribute("aria-current", "page");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(menu.getByRole("link", {name:"고객센터", exact:true})).toBeHidden();
});

test("사이드바: 키보드로 설정을 펼치고, 접혀 있을 때는 탭 키가 안쪽 메뉴로 들어가지 않는다", async ({page}) => {
  await page.goto("/dashboard", {waitUntil:"networkidle"});
  const {menu, toggle} = sidebar(page);
  await toggle.focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).not.toHaveText("보안 센터");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", {name:"보안 센터"})).toBeFocused();
});

test.describe("휴대폰", () => {
  test.use({viewport:{width:390, height:844}});
  test("메뉴에서도 설정을 펼쳐 이동하고, 이동하면 메뉴가 닫힌다", async ({page}) => {
    await page.goto("/dashboard", {waitUntil:"networkidle"});
    await page.getByRole("button", {name:"메뉴 열기"}).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", {name:"설정"}).click();
    await dialog.getByRole("link", {name:"시스템 설정"}).click();
    await expect(page).toHaveURL(/\/settings\/system$/);
    await expect(dialog).toHaveCount(0);
  });
});
