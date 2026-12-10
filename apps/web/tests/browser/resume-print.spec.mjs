import { expect, test } from "@playwright/test";

// 로그아웃 상태: 이력서와 보관함은 이 브라우저에 저장된다. 가상의 이력서로 PDF 화면을 확인한다.
const resume = {
  name: "김지원", nameEnGiven: "Jiwon", nameEnFamily: "Kim", birthDate: "2002-03-04", phone: "010-1234-5678", email: "jiwon@example.com",
  region: "서울특별시", city: "관악구", addressDetail: "관악로 1", school: "한빛대학교", major: "컴퓨터공학과",
  body: "사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다.", motivation: "현장의 대기 시간을 줄이고 싶습니다.",
  entries: [
    { id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "2025.07 – 2025.12", action: "배차 대시보드 가상 스크롤", result: "첫 화면 4.2초 → 1.6초", links: [] },
    { id: "project-map", kind: "project", title: "점자 지도 웹앱", role: "팀장", period: "2025.03 – 2025.06", action: "Next.js로 스크린 리더용 지도", result: "", links: [{ id: "l1", url: "https://map.example.com" }] },
  ],
};
const item = { level: "", category: "", org: "", period: "", links: [], star: null, tags: [], detail: "", updated: "2026-12-10T00:00:00.000Z" };
const items = [
  { ...item, id: "s1", kind: "skill", title: "React", level: "confident" },
  { ...item, id: "a1", kind: "activity", title: "교내 해커톤 우수상", category: "award", period: "2025.05", detail: "접근성 지도로 우수상" },
];
const english = { profile: { body: "A frontend developer who cuts waiting time." }, entries: { "career-main": { title: "Gaon Logistics", role: "Frontend Intern", action: "Virtual scrolling for the dispatch dashboard" } }, sources: {} };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
  await page.goto("/dashboard");
  await page.evaluate(([r, i, en]) => {
    localStorage.setItem("intro.resume.source.v1", JSON.stringify(r));
    localStorage.setItem("intro.vault.items.v1", JSON.stringify({ items: i }));
    localStorage.setItem("intro.resume.en.v1", JSON.stringify(en));
    localStorage.setItem("intro.welcome.dismissed", String(Date.now()));
  }, [resume, items, english]);
});

test("내 이력서의 'PDF로 저장' → A4 문서로 정리하고, 민감한 칸은 켤 때만 넣는다", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "PDF로 저장" }).click();
  await expect(page).toHaveURL(/\/resume\/print$/);
  const sheet = page.getByRole("article", { name: "인쇄할 이력서" });
  await expect(sheet.getByRole("heading", { name: "김지원" })).toBeVisible();
  await expect(sheet).toContainText("Jiwon Kim");
  for (const heading of ["자기소개", "학력", "경력", "프로젝트", "기술 스택", "활동·수상·자격"]) {
    await expect(sheet.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(sheet).toContainText("첫 화면 4.2초 → 1.6초");
  await expect(sheet).toContainText("https://map.example.com/");
  await expect(sheet).toContainText("자신 있음");
  await expect(sheet).toContainText("서울특별시 관악구");
  await expect(sheet).not.toContainText("2002-03-04");
  await expect(sheet).not.toContainText("관악로 1");
  await expect(sheet.getByRole("heading", { name: "지원 동기" })).toHaveCount(0);

  const settings = page.getByRole("complementary", { name: "PDF 설정" });
  await settings.getByRole("checkbox", { name: "생년월일" }).check();
  await settings.getByRole("combobox", { name: "주소" }).selectOption("full");
  await settings.getByRole("checkbox", { name: "지원 동기" }).check();
  await expect(sheet).toContainText("2002-03-04");
  await expect(sheet).toContainText("서울특별시 관악구 관악로 1");
  await expect(sheet.getByRole("heading", { name: "지원 동기" })).toBeVisible();

  await expect(page).toHaveTitle("김지원_이력서");
  await settings.getByRole("button", { name: "PDF로 저장" }).click();
  expect(await page.evaluate(() => window.__printed)).toBe(1);
});

test("영문판으로: 번역한 글만 넣고, 빠진 항목 수를 알린다", async ({ page }) => {
  await page.goto("/resume/print");
  await page.getByRole("radio", { name: "English" }).check();
  const sheet = page.getByRole("article", { name: "인쇄할 이력서" });
  await expect(sheet.getByRole("heading", { name: "Jiwon Kim" })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Experience" })).toBeVisible();
  await expect(sheet).toContainText("Gaon Logistics");
  await expect(sheet).not.toContainText("점자 지도");
  await expect(page.getByRole("status").filter({ hasText: "번역하지 않은 경력·프로젝트 1개는 빠졌어요." })).toBeVisible();
  await expect(page).toHaveTitle("Jiwon Kim_Resume");
});

test("인쇄(=PDF)에는 설정 칸 없이 A4 문서만 나온다", async ({ page }) => {
  await page.goto("/resume/print");
  await expect(page.getByRole("article", { name: "인쇄할 이력서" })).toContainText("김지원");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("complementary", { name: "PDF 설정" })).toBeHidden();
  await expect(page.getByRole("navigation")).toHaveCount(0);  // 앱 사이드바도 없다
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.length).toBeGreaterThan(10_000);
});

test("빈 이력서면 저장 버튼을 끄고 이력서 작성으로 안내한다", async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
  await page.goto("/resume/print");
  await expect(page.getByText("아직 이력서에 적은 내용이 없어요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "PDF로 저장" })).toBeDisabled();
});
