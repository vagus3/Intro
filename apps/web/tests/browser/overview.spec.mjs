import { expect, test } from "@playwright/test";

test("지원서 목록 주소는 지원 현황으로 옮겨지고 메뉴에서 빠진다", async ({page}) => {
  await page.goto("/applications");
  await expect(page).toHaveURL(/\/overview$/);
  const menu = page.getByRole("navigation", {name:"주 메뉴"});
  await expect(menu.getByRole("link", {name:"지원 현황"})).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", {name:"지원서 목록"})).toHaveCount(0);
  // 랜딩 머리에는 기능 탭 대신 '서비스 이용하러 가기'만 있다
  await page.goto("/");
  await expect(page.getByRole("navigation", {name:"플랫폼 주요 기능"})).toHaveCount(0);
  await expect(page.locator("header.landing-nav").getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard?welcome=1");
  await expect(page.getByRole("link", {name:"지원서 목록"})).toHaveCount(0);
});

test("지원 현황은 모든 공고를 마감 순서로 문항 상태·다음 할 일과 함께 보여 준다", async ({page}) => {
  await page.goto("/overview", { waitUntil: "networkidle" });
  const list = page.getByRole("region", {name:"진행 중인 지원서"});
  await expect(list.getByRole("heading", {level:3})).toHaveText(["누리소프트", "한빛테크", "모아페이", "Sakura Systems"]);
  const hanbit = list.getByRole("listitem").filter({has: page.getByRole("heading", {name:"한빛테크"})});
  for (const text of ["지원 동기와 입사 후 목표", "495 / 700자", "가장 어려웠던 기술 문제", "아직 비어 있어요", "3자 초과", "작성 중"]) await expect(hanbit).toContainText(text);
  await expect(list.getByRole("link", {name:"모아페이 지원서 검토하기"})).toHaveAttribute("href", "/applications/moa-intern");
  await list.getByRole("link", {name:"한빛테크 지원서 이어 쓰기"}).click();
  await expect(page).toHaveURL(/\/applications\/hanbit-frontend$/);
  await expect(page.getByRole("navigation", {name:"주 메뉴"}).getByRole("link", {name:"지원 현황"})).toHaveAttribute("aria-current", "page");
  await page.getByRole("navigation", {name:"경로"}).getByRole("link", {name:"지원 현황"}).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test.describe("휴대폰", () => {
  test.use({viewport:{width:390, height:844}});
  test("지원 현황 목록이 옆으로 넘치지 않는다", async ({page}) => {
    await page.goto("/overview");
    await expect(page.getByRole("heading", {name:"한빛테크"})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
