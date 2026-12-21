import { expect, test } from "@playwright/test";

test.describe("디자인 시스템 카탈로그", () => {
  test("알림은 심각도에 맞는 role을 쓴다", async ({ page }) => {
    await page.goto("/design");
    const alert = page.locator("#alert");
    await expect(alert.getByRole("alert")).toHaveCount(3);
    await expect(alert.getByRole("status")).toHaveCount(2);
  });

  test("입력 오류는 aria-invalid와 연결된다", async ({ page }) => {
    await page.goto("/design");
    const email = page.getByLabel("이메일");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAccessibleDescription("형식이 올바르지 않아요.");
  });

  test("탭은 화살표 키로 이동한다", async ({ page }) => {
    await page.goto("/design");
    await page.getByRole("tab", { name: "첫째" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "둘째" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveText("둘째 탭 내용");
  });

  test("모달은 Esc로 닫히고 포커스가 돌아온다", async ({ page }) => {
    await page.goto("/design");
    const opener = page.getByRole("button", { name: "모달 열기" });
    await opener.click();
    await expect(page.getByRole("dialog", { name: "모달 제목" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("토스트가 뜬다", async ({ page }) => {
    await page.goto("/design");
    await page.getByRole("button", { name: "토스트 보이기" }).click();
    await expect(page.getByText("저장했어요").last()).toBeVisible();
  });

  test("화면 모습이 유지된다", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await page.goto("/design");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("#alert")).toHaveScreenshot("alert.png", { maxDiffPixelRatio: 0.03 });
    await expect(page.locator("#form")).toHaveScreenshot("form.png", { maxDiffPixelRatio: 0.03 });
  });
});
