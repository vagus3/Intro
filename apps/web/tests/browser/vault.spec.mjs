import { expect, test } from "@playwright/test";

// 로그아웃 상태, API 없음: 보관함은 이 브라우저에 저장된다.
test("보관함 항목을 추가하고 공고에 맞춰 바로 확인한 뒤 공고별 이력서를 만든다", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1, name: "경험 보관함" })).toBeVisible();

  await page.getByRole("link", { name: "기술 스택 추가" }).click();
  await page.getByLabel("기술 이름").fill("React, TypeScript");
  await page.getByLabel("자신 있음").check();
  await page.getByRole("button", { name: "저장" }).click();
  const list = page.getByRole("region", { name: "보관함 항목" });
  await expect(list.getByText("React", { exact: true })).toBeVisible();
  await expect(list.getByText("TypeScript", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "활동 추가" }).click();
  await page.getByLabel("활동명").fill("교내 해커톤");
  await page.getByLabel("기간").fill("2025.05");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(list.getByText("교내 해커톤", { exact: true })).toBeVisible();

  await page.getByLabel("선택: React").check();
  await page.getByLabel("선택: TypeScript").check();
  await page.goto("/vault?posting=hanbit-frontend");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("선택: React").check();
  await page.getByLabel("선택: TypeScript").check();
  const panel = page.getByRole("region", { name: "공고에 맞춰 추천 받기" });
  await expect(panel.getByText("필수 기술 2/2")).toBeVisible();
  await expect(panel.getByText("아직 없음").first()).toBeVisible();
  await expect(panel.getByText("연결할 수 없어요")).toBeVisible();

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("region", { name: "보관함 항목" }).getByText("React", { exact: true })).toBeVisible();

  await page.goto("/vault?view=resumes");
  await page.waitForLoadState("networkidle");
  await page.locator("li").filter({ hasText: "한빛테크" }).getByRole("button", { name: "만들기" }).click();
  await expect(page.getByRole("heading", { name: "한빛테크 지원용 이력서" })).toBeVisible();
  await expect(page.getByRole("button", { name: "텍스트 복사" })).toBeVisible();
  await expect(page.getByRole("button", { name: /위로|Up/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "미리 보기" })).toBeVisible();
  await expect(page.getByRole("complementary").getByText("React", { exact: true })).toBeVisible();

  await page.goto("/vault?view=timeline");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status").filter({ hasText: "활동 1개" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "교내 해커톤" })).toBeVisible();
});

test("이력서 경력 카드의 '이력서에서 수정'은 대시보드의 그 항목으로 이동해 포커스를 둔다", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    localStorage.setItem(
      "intro.resume.source.v1",
      JSON.stringify({
        name: "김지원",
        entries: [{ id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "", action: "", result: "", links: [] }],
      }),
    ),
  );
  await page.reload();
  await page.waitForLoadState("networkidle");
  const card = page.getByRole("listitem").filter({ hasText: "가온물류" });
  await expect(card.getByText("이력서", { exact: true })).toBeVisible();
  await card.getByRole("link", { name: "이력서에서 수정" }).click();
  await expect(page).toHaveURL(/\/dashboard#entry-career-main$/);
  await expect(page.locator("#entry-career-main")).toBeFocused();
});
