import { expect, test } from "@playwright/test";

// 로그아웃 상태, API 없음: 보관함은 이 브라우저에 저장된다. 가상의 이력서와 보관함 항목을 넣고 시작한다.
const resume = {
  name: "김지원",
  entries: [
    { id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "2025.07 ~ 2025.12", action: "React와 TypeScript로 배차 대시보드를 만들고 접근성 점검을 맡았어요", result: "배차 확인 시간을 40% 줄였어요", links: [] },
    { id: "project-map", kind: "project", title: "점자 지도 웹앱", role: "팀장", period: "2025.03 ~ 2025.06", action: "Next.js로 스크린 리더 사용자를 위한 지도 서비스를 만들었어요", result: "사용자 테스트 12명", links: [] },
  ],
};
const base = { level: "", category: "", org: "", period: "", links: [], star: null, tags: [], detail: "", updated: "2026-12-10T00:00:00.000Z" };
const items = [
  { ...base, id: "s1", kind: "skill", title: "React", level: "confident" },
  { ...base, id: "s2", kind: "skill", title: "TypeScript", level: "confident" },
  { ...base, id: "s4", kind: "skill", title: "Python", level: "used" },
  { ...base, id: "t2", kind: "trait", title: "기준을 맞추는 협업", detail: "디자이너와 컴포넌트 기준을 문서로 맞췄어요", tags: ["협업"] },
  { ...base, id: "a1", kind: "activity", title: "교내 해커톤 우수상", category: "award", period: "2025.05", detail: "팀원 4명과 협업해 접근성 지도를 만들었어요", tags: ["협업", "접근성"] },
];

async function seed(page, extra = {}) {
  await page.goto("/vault");
  await page.evaluate(([r, i, more]) => {
    localStorage.setItem("intro.resume.source.v1", JSON.stringify(r));
    localStorage.setItem("intro.vault.items.v1", JSON.stringify({ items: i }));
    for (const [key, value] of Object.entries(more)) localStorage.setItem(key, value);
  }, [resume, items, extra]);
}

test("보드: 네 칸과 검색, 맞는 공고를 고르면 카드에 공고 용어가 보이고 추천 조합으로 공고별 이력서를 만든다", async ({ page }) => {
  await seed(page);
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");

  const board = page.getByRole("region", { name: "보관함 항목" });
  for (const name of ["경력·프로젝트", "활동", "기술 스택", "성격·강점"]) {
    await expect(board.getByRole("heading", { name: new RegExp(`^${name}`) })).toBeVisible();
  }

  const search = page.getByRole("searchbox", { name: "보관함 검색" });
  await search.fill("해커톤");
  await expect(page.getByRole("status").filter({ hasText: "1개 찾음" })).toBeVisible();
  await expect(board.getByText("교내 해커톤 우수상", { exact: true })).toBeVisible();
  await expect(board.getByText("React", { exact: true })).toHaveCount(0);
  await search.fill("");

  const ranking = page.getByRole("list", { name: "맞는 순서" });
  await ranking.getByRole("button", { name: /한빛테크/ }).click();
  await expect(page).toHaveURL(/posting=hanbit-frontend/);
  await expect(ranking.getByRole("button", { name: /한빛테크/ })).toHaveAttribute("aria-pressed", "true");
  const react = board.getByRole("listitem").filter({ has: page.getByText("React", { exact: true }) });
  await expect(react.getByText("필수 · React")).toBeVisible();
  await expect(react.getByText("이 공고에 추천")).toBeVisible();

  await page.getByRole("button", { name: "이 공고에 맞게 고르기" }).click();
  await expect(page.getByText(/이 공고에 맞는 항목 \d+개를 골랐어요/)).toBeVisible();
  await expect(page.getByLabel("선택: React")).toBeChecked();
  await expect(page.getByLabel("선택: TypeScript")).toBeChecked();
  await expect(page.getByLabel("선택: Python")).not.toBeChecked();
  await expect(page.getByRole("heading", { name: "맞는 공고" }).locator("xpath=..").getByText(/고른 \d+개로 비교했어요/)).toBeVisible();

  await page.getByRole("button", { name: "고른 조합으로 공고별 이력서 만들기" }).click();
  await expect(page).toHaveURL(/view=resumes/);
  await expect(page.getByRole("heading", { name: "한빛테크 지원용 이력서" })).toBeVisible();
  await expect(page.getByRole("complementary").getByText("React", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary").getByText("Python", { exact: true })).toHaveCount(0);
});

test("경험 지도: 노드를 누르면 미리 보기와 연결된 경험, 키보드로도 열고 고를 수 있다", async ({ page }) => {
  await seed(page);
  await page.goto("/vault?layout=map&posting=hanbit-frontend");
  await page.waitForLoadState("networkidle");

  const map = page.getByRole("group", { name: "경험 지도" });
  await expect(map).toBeVisible();
  await expect(page.getByRole("button", { name: "경험 지도" })).toHaveAttribute("aria-pressed", "true");
  for (const name of ["가온물류", "React", "교내 해커톤 우수상", "기준을 맞추는 협업"]) {
    await expect(map.getByRole("button", { name: new RegExp(`^${name} ·`) })).toBeVisible();
  }

  // 노드가 지도 안에 있고 서로 겹치지 않는다(움직임이 멈출 때까지 기다린다).
  await page.waitForTimeout(1500);
  const frame = await map.boundingBox();
  const boxes = await map.getByRole("button").evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  for (const [i, a] of boxes.entries()) {
    expect(a.left).toBeGreaterThanOrEqual(frame.x - 1);
    expect(a.right).toBeLessThanOrEqual(frame.x + frame.width + 1);
    for (const b of boxes.slice(i + 1)) {
      const apart = a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
      expect(apart).toBe(true);
    }
  }

  await map.getByRole("button", { name: /^교내 해커톤 우수상 ·/ }).click();
  const preview = page.getByRole("region", { name: "교내 해커톤 우수상" });
  await expect(preview).toBeVisible();
  await expect(preview.getByText("연결된 경험")).toBeVisible();
  await preview.getByRole("button", { name: /기준을 맞추는 협업/ }).click();
  await expect(page.getByRole("region", { name: "기준을 맞추는 협업" })).toBeVisible();

  const react = map.getByRole("button", { name: /^React ·/ });
  await react.focus();
  await page.keyboard.press("Enter");
  const reactPreview = page.getByRole("region", { name: "React" });
  await expect(reactPreview).toBeVisible();
  await reactPreview.getByRole("button", { name: "이 항목 고르기" }).click();
  await expect(reactPreview.getByRole("button", { name: "고름" })).toHaveAttribute("aria-pressed", "true");
  await expect(map.getByRole("button", { name: /^React · 기술 스택 · 고름/ })).toBeVisible();
  await expect(page.getByText("항목 7개 · 1개 고름")).toBeVisible();
});

test("경험 지도: 마우스가 다가오면 노드가 비켜나고, '동작 줄이기'를 켜면 움직이지 않는다", async ({ page }) => {
  await seed(page);
  await page.goto("/vault?layout=map");
  await page.waitForLoadState("networkidle");
  const map = page.getByRole("group", { name: "경험 지도" });
  const node = map.getByRole("button", { name: /^Python ·/ });
  await page.waitForTimeout(1500);
  await node.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = await node.boundingBox();
  // 노드 왼쪽 가까이에서 마우스를 움직이면 오른쪽으로 밀려난다.
  await page.mouse.move(before.x - 60, before.y + before.height / 2);
  await page.mouse.move(before.x - 12, before.y + before.height / 2, { steps: 6 });
  await expect.poll(async () => (await node.boundingBox()).x - before.x, { timeout: 3000 }).toBeGreaterThan(4);

  await seed(page, { "intro.display.reduceMotion": "1" });
  await page.goto("/vault?layout=map");
  await page.waitForLoadState("networkidle");
  const still = page.getByRole("group", { name: "경험 지도" }).getByRole("button", { name: /^Python ·/ });
  await still.scrollIntoViewIfNeeded();
  const first = await still.boundingBox();
  await page.mouse.move(first.x - 60, first.y + first.height / 2);
  await page.mouse.move(first.x - 12, first.y + first.height / 2, { steps: 6 });
  await page.waitForTimeout(500);
  expect(await still.boundingBox()).toEqual(first);
});
