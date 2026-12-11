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
  await page.getByLabel("설명").fill("팀원과 협업해 접근성 지도를 만들었어요");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(list.getByText("교내 해커톤", { exact: true })).toBeVisible();

  // 오른쪽 '맞는 공고': 고르지 않으면 보관함 전체 기준, 잘 맞는 공고가 먼저 온다.
  const side = page.getByRole("region", { name: "맞는 공고" });
  await expect(side.getByRole("status")).toContainText("보관함 전체");
  const rows = side.getByRole("list", { name: "공고 목록" }).locator("> li");
  await expect(rows.first()).toContainText("한빛테크");
  await expect(rows.last()).toContainText("누리소프트");

  // 고르면 트레이에 담기고, 사이드바가 그 조합으로 다시 계산한다.
  await page.getByLabel("선택: React").check();
  await expect(page.getByRole("heading", { name: "고른 경험 1개" })).toBeVisible();
  await expect(side.getByRole("status")).toContainText("고른 경험 1개");
  await page.getByRole("button", { name: "빼기: React" }).click();
  await expect(page.getByRole("heading", { name: "고른 경험이 없어요" })).toBeVisible();

  // 공고를 펼치면 바로 확인이 보이고, '맞는 경험 담기'가 그 공고를 채우는 경험을 고른다.
  await side.getByRole("button", { name: /한빛테크/ }).click();
  await expect(page).toHaveURL(/posting=hanbit-frontend/);
  await expect(side.getByText("필수 기술 2/2")).toBeVisible();
  await expect(side.getByText("아직 없음").first()).toBeVisible();
  await expect(side.getByText("연결할 수 없어요")).toBeVisible();
  await expect(list.getByRole("listitem").filter({ hasText: "교내 해커톤" }).getByText("인재상 2개")).toBeVisible();
  await side.getByRole("button", { name: "이 공고에 맞는 경험 담기" }).click();
  await expect(page.getByRole("heading", { name: "고른 경험 3개" })).toBeVisible();
  await expect(page.getByLabel("선택: 교내 해커톤")).toBeChecked();

  // 검색
  await page.getByRole("searchbox", { name: "보관함 검색" }).fill("해커톤");
  await expect(list.getByText("React", { exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "보관함 검색" }).fill("");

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

test("경험 지도: 노드가 마우스를 피해 밀려나고, 누르면 고른다", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    localStorage.setItem(
      "intro.vault.items.v1",
      JSON.stringify({
        items: [
          { id: "s1", kind: "skill", title: "React", level: "confident" },
          { id: "a1", kind: "activity", title: "교내 해커톤", detail: "React로 지도를 만들었어요", tags: ["협업"] },
          { id: "t1", kind: "trait", title: "끈기", tags: ["협업"] },
        ],
      }),
    ),
  );
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "지도", exact: true }).click();
  const map = page.getByRole("group", { name: "경험 지도" });
  const node = map.getByRole("button", { name: "끈기" });
  await expect(node).toBeVisible();
  await expect(map.locator("line")).toHaveCount(2); // React–해커톤(기술 이름), 해커톤–끈기(#협업)

  // 자리를 잡을 때까지 기다린다.
  const settled = async () => {
    let last = await node.boundingBox();
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(100);
      const next = await node.boundingBox();
      if (Math.abs(next.x - last.x) < 0.5 && Math.abs(next.y - last.y) < 0.5) return next;
      last = next;
    }
    return last;
  };
  await node.scrollIntoViewIfNeeded();
  const before = await settled();
  // 노드 왼쪽 바로 옆으로 마우스를 빠르게 가져가면 오른쪽으로 밀려난다.
  await page.mouse.move(before.x - 120, before.y + before.height / 2);
  await page.mouse.move(before.x - 12, before.y + before.height / 2, { steps: 4 });
  await expect.poll(async () => (await node.boundingBox()).x).toBeGreaterThan(before.x + 4);

  await node.click();
  await expect(node).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "고른 경험 1개" })).toBeVisible();
});
