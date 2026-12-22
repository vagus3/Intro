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

test("공고 사이드바: 검색으로 공고를 찾고, 닫으면 넓게 쓰며, 다시 열 때까지 기억한다", async ({ page }) => {
  await seed(page);
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  const sidebar = page.getByRole("complementary", { name: "공고와 맞춰 보기" });
  const ranking = sidebar.getByRole("list", { name: "맞는 순서" });
  const all = await ranking.getByRole("listitem").count();
  expect(all).toBeGreaterThan(1);

  await sidebar.getByRole("searchbox", { name: "공고 검색" }).fill("sakura");
  await expect(sidebar.getByRole("status").filter({ hasText: `공고 ${all}개 중 1개` })).toBeVisible();
  await expect(ranking.getByRole("listitem")).toHaveCount(1);
  await sidebar.getByRole("searchbox", { name: "공고 검색" }).fill("접근성");  // 인재상·기술로도 찾는다
  await expect(ranking.getByRole("button", { name: /한빛테크/ })).toBeVisible();
  await sidebar.getByRole("searchbox", { name: "공고 검색" }).fill("없는 회사");
  await expect(sidebar.getByText("검색과 맞는 공고가 없어요.")).toBeVisible();

  await sidebar.getByRole("button", { name: "공고 패널 닫기" }).click();
  await expect(page.getByRole("complementary", { name: "공고와 맞춰 보기" })).toHaveCount(0);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("complementary", { name: "공고와 맞춰 보기" })).toHaveCount(0);
  await page.getByRole("button", { name: "공고 패널 열기" }).click();
  await expect(page.getByRole("complementary", { name: "공고와 맞춰 보기" })).toBeVisible();
});

test("밑줄 링크 없이 버튼으로: 보관함 화면의 동작은 버튼 모양이다", async ({ page }) => {
  await seed(page);
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  const underlined = await page.evaluate(() =>
    [...document.querySelectorAll("main a, main button")].filter(el => getComputedStyle(el).textDecorationLine.includes("underline")).map(el => el.textContent.trim()),
  );
  expect(underlined).toEqual([]);
  await expect(page.getByRole("button", { name: "선택 해제" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "그래프로 보기" })).toHaveAttribute("href", "/vault/graph");
});

test("경험 그래프: 점과 선, 검색·설정·로컬 그래프, 키보드로 고르기", async ({ page }) => {
  await seed(page, { "intro.display.reduceMotion": "1" });
  await page.goto("/vault");
  await page.getByRole("link", { name: "그래프로 보기" }).click();
  await expect(page).toHaveURL(/\/vault\/graph$/);
  await expect(page.getByRole("heading", { level: 1, name: "경험 그래프" })).toBeVisible();

  const graph = page.getByRole("group", { name: "경험 그래프" });
  const nodes = graph.locator("[data-node]");
  // 카드 7개(이력서 2 + 보관함 5) + 태그 2개(#협업, #접근성)
  await expect(nodes).toHaveCount(9);
  await expect(graph.getByRole("button", { name: /^#협업, 태그, 연결 2개$/ })).toBeVisible();
  await expect(page.getByText(/점 9개 · 선 \d+개/)).toBeVisible();

  // 많이 이어진 점이 더 크다
  const radius = name => graph.getByRole("button", { name }).locator("circle").first().getAttribute("r");
  expect(Number(await radius(/^React, 기술 스택/))).toBeGreaterThan(Number(await radius(/^Python, 기술 스택/)));

  // 점을 누르면 내용과 이어진 항목
  await graph.getByRole("button", { name: /^교내 해커톤 우수상,/ }).locator("circle").first().click();  // 이름 글자는 누름을 받지 않는다
  const panel = page.getByRole("complementary", { name: "고른 점" });
  await expect(panel.getByRole("heading", { name: "교내 해커톤 우수상" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: /이어진 항목 \d+개/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: "보관함에서 수정" })).toHaveAttribute("href", "/vault?edit=a1");
  await panel.getByRole("button", { name: /^#협업/ }).click();
  await expect(panel.getByRole("heading", { name: "#협업" })).toBeVisible();

  // 이 점 둘레만(로컬 그래프): #협업과 이어진 두 항목만 남는다
  await panel.getByRole("checkbox", { name: "이 점 둘레만 보기" }).check();
  await expect(nodes).toHaveCount(3);
  await panel.getByRole("checkbox", { name: "이 점 둘레만 보기" }).uncheck();
  await expect(nodes).toHaveCount(9);

  // 검색은 그 글이 든 점만
  await page.getByRole("searchbox", { name: "그래프 검색" }).fill("Script");
  await expect(nodes).toHaveCount(2);  // TypeScript 기술과, 글에 TypeScript가 든 가온물류
  await page.getByRole("searchbox", { name: "그래프 검색" }).fill("");

  // 설정: 태그를 숨기면 같은 태그 카드끼리 바로 잇는다. 기본값으로 되돌리기
  await page.getByRole("button", { name: "그래프 설정" }).click();
  const settings = page.getByRole("region", { name: "그래프 설정" });
  await settings.getByRole("checkbox", { name: "태그를 점으로 보이기" }).uncheck();
  await expect(nodes).toHaveCount(7);
  await page.reload();
  await expect(page.getByRole("group", { name: "경험 그래프" }).locator("[data-node]")).toHaveCount(7);  // 설정을 기억한다
  await page.getByRole("button", { name: "그래프 설정" }).click();
  await page.getByRole("region", { name: "그래프 설정" }).getByRole("button", { name: "기본값으로 되돌리기" }).click();
  await expect(page.getByRole("group", { name: "경험 그래프" }).locator("[data-node]")).toHaveCount(9);

  // 키보드: 점에 초점을 두고 Enter로 고른다. 확대 버튼은 화면 변환을 바꾼다
  const python = page.getByRole("group", { name: "경험 그래프" }).getByRole("button", { name: /^Python, 기술 스택/ });
  await python.focus();
  await page.keyboard.press("Enter");
  await expect(python).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("complementary", { name: "고른 점" }).getByText("이어진 항목이 없어요.", { exact: false })).toBeVisible();
  const viewport = page.locator("svg.graph-canvas > g");
  const before = await viewport.getAttribute("transform");
  await page.getByRole("button", { name: "확대" }).click();
  expect(await viewport.getAttribute("transform")).not.toBe(before);
});

test("경험 그래프: 마우스를 올리면 이어진 점만 밝히고, 바탕을 끌면 움직이며, 동작 줄이기면 한 번에 자리를 잡는다", async ({ page }) => {
  await seed(page, { "intro.display.reduceMotion": "1" });
  await page.goto("/vault/graph");
  const graph = page.getByRole("group", { name: "경험 그래프" });
  const react = graph.getByRole("button", { name: /^React, 기술 스택/ });
  await expect(graph.locator("[data-node]")).toHaveCount(9);  // 이력서와 보관함을 다 읽은 뒤
  await page.waitForLoadState("networkidle");
  const first = await react.getAttribute("transform");
  await page.waitForTimeout(400);
  expect(await react.getAttribute("transform")).toBe(first);  // 움직이지 않는다

  await react.locator("circle").first().hover();
  await expect(page.locator("svg.graph-canvas")).toHaveAttribute("data-focus", "");
  await expect(graph.getByRole("button", { name: /^Python, 기술 스택/ })).not.toHaveAttribute("data-near", "");
  await expect(graph.getByRole("button", { name: /^가온물류,/ })).toHaveAttribute("data-near", "");

  const viewport = page.locator("svg.graph-canvas > g");
  const before = await viewport.getAttribute("transform");
  const box = await graph.boundingBox();
  await page.mouse.move(box.x + 12, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 60, { steps: 4 });
  await page.mouse.up();
  expect(await viewport.getAttribute("transform")).not.toBe(before);
});

test("경험 그래프: 우클릭 메뉴(점·바탕), 키보드로 고르기, Esc로 닫기", async ({ page }) => {
  await seed(page, { "intro.display.reduceMotion": "1" });
  await page.goto("/vault/graph");
  const graph = page.getByRole("group", { name: "경험 그래프" });
  const nodes = graph.locator("[data-node]");
  await expect(nodes).toHaveCount(9);
  await page.waitForLoadState("networkidle");

  // 점 위 우클릭: 그 점의 메뉴. 이 점 둘레만 보기를 고르면 #협업과 이어진 항목만 남는다
  await graph.getByRole("button", { name: /^#협업, 태그/ }).locator("circle").first().click({ button: "right" });
  const menu = page.getByRole("menu", { name: "#협업 메뉴" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "이 태그로 찾기" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "이 점 둘레만 보기" }).click();
  await expect(menu).toBeHidden();
  await expect(nodes).toHaveCount(3);
  await expect(page.getByRole("complementary", { name: "고른 점" }).getByRole("heading", { name: "#협업" })).toBeVisible();

  // 바탕 우클릭: 화면 메뉴. 전체 그래프 보기로 되돌린다
  const box = await graph.boundingBox();
  await page.mouse.click(box.x + 14, box.y + 14, { button: "right" });
  const bgMenu = page.getByRole("menu", { name: "그래프 메뉴" });
  await expect(bgMenu).toBeVisible();
  await bgMenu.getByRole("menuitem", { name: "전체 그래프 보기" }).click();
  await expect(nodes).toHaveCount(9);

  // 카드 점: 수정 항목. 화살표로 옮기고 Esc로 닫는다
  await graph.getByRole("button", { name: /^교내 해커톤 우수상,/ }).locator("circle").first().click({ button: "right" });
  const cardMenu = page.getByRole("menu", { name: "교내 해커톤 우수상 메뉴" });
  await expect(cardMenu.getByRole("menuitem", { name: "보관함에서 수정" })).toBeVisible();
  await expect(cardMenu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cardMenu.getByRole("menuitem").nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cardMenu).toBeHidden();
});

test("경험 그래프: 움직이다가 가만두면 멈춘다(애니메이션)", async ({ page }) => {
  await seed(page);
  await page.goto("/vault/graph");
  const react = page.getByRole("group", { name: "경험 그래프" }).getByRole("button", { name: /^React, 기술 스택/ });
  await expect(react).toBeVisible();
  await expect.poll(async () => {
    const a = await react.getAttribute("transform");
    await page.waitForTimeout(250);
    return a === (await react.getAttribute("transform"));
  }, { timeout: 15000, intervals: [100] }).toBe(true);
});
