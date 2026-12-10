import { expect, test } from "@playwright/test";

// 눌리는 곳은 밑줄 대신 버튼 모양으로 보인다. 화면마다 링크·버튼·접기 제목의 계산된 글자 장식을 확인한다.
// (경험 보관함과 작성실은 각각 feature/vault-board-map, feature/ai-rag-pipeline에서 바꿨으니 병합 뒤 여기에 더한다.)
const pages = ["/", "/pricing", "/settings/billing", "/job-sites", "/dashboard", "/help", "/settings/privacy", "/settings/terms"];

async function underlined(page) {
  return page.locator("a, button, summary, [role='button'], mark").evaluateAll(nodes => nodes
    .filter(node => getComputedStyle(node).textDecorationLine.includes("underline"))
    .map(node => (node.textContent || node.getAttribute("aria-label") || node.tagName).trim().slice(0, 40)));
}

for (const path of pages) {
  test("밑줄 없는 버튼: " + path, async ({page}) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await underlined(page)).toEqual([]);
  });
}

test("요금제의 체험 링크·안내 링크, 첫 화면의 개인정보처리방침은 테두리 있는 버튼이다", async ({page}) => {
  await page.goto("/");
  const privacy = page.getByRole("link", {name:"개인정보처리방침 보기"});
  await expect(privacy).toHaveCSS("border-top-style", "solid");
  await expect(privacy).toHaveCSS("text-decoration-line", "none");
  await page.goto("/pricing");
  const note = page.locator(".pricing-notes a").first();
  await expect(note).toHaveCSS("border-top-style", "solid");
  await expect(note).toHaveCSS("text-decoration-line", "none");
});
