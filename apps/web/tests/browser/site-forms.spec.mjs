import { expect, test } from "@playwright/test";

// 채용 사이트 카드의 '양식 기준': AI가 사이트에 들어가 보지 않아도 쓰는 기준(apps/web/src/lib/site-forms.json).
// 공식 문서로 확인한 사이트는 '확인됨'과 출처, 아직 확인하지 않은 사이트는 '확인 전 기본값'으로 보인다.

function card(page, name) {
  return page.locator("article.job-site-card").filter({has: page.getByRole("heading", {level:3, name, exact:true})});
}

test("Greenhouse 양식 기준: 확인됨, 필수 칸, 파일 형식, 출처", async ({page}) => {
  await page.goto("/job-sites", {waitUntil:"networkidle"});
  const greenhouse = card(page, "Greenhouse");
  const standard = greenhouse.locator("details.site-form");
  await expect(standard).not.toHaveAttribute("open", "");
  await standard.locator("summary").click();
  await expect(standard.locator("summary .site-form-status")).toHaveText("확인됨");
  await expect(standard).toContainText("이름(First name) (필수)");
  await expect(standard).toContainText("pdf · doc · docx · txt · rtf");
  await expect(standard.getByRole("link", {name:/Greenhouse Job Board API/})).toHaveAttribute("href", "https://docs.greenhouse.io/job-board.html");
  await expect(standard).toContainText("2026-12-10 확인");
});

test("사람인 양식 기준: 확인 전 기본값이고, 화면·공고의 기준이 우선이라고 알린다", async ({page}) => {
  await page.goto("/job-sites", {waitUntil:"networkidle"});
  const standard = card(page, "사람인").locator("details.site-form");
  await standard.locator("summary").click();
  await expect(standard.locator("summary .site-form-status")).toHaveText("확인 전 기본값");
  await expect(standard).toContainText("공백 포함, 줄바꿈 1자");
  await expect(standard).toContainText("지원서 화면이나 공고에 적힌 기준이 있으면 그 기준을 따라요.");
  await expect(standard.getByRole("link")).toHaveCount(0);
});

test("양식 기준은 마이나비처럼 일본 사이트의 이름 읽기(フリガナ) 칸도 보여 준다", async ({page}) => {
  await page.goto("/job-sites", {waitUntil:"networkidle"});
  const standard = card(page, "마이나비").locator("details.site-form");
  await standard.locator("summary").click();
  await expect(standard).toContainText("성·이름(姓·名)과 이름 읽기(フリガナ)");
  await expect(standard).toContainText("학창 시절 힘쓴 일(ガクチカ)");
});
