import { expect, test } from "@playwright/test";

// 고객센터: FAQ 검색·딥링크, 로그아웃 상태의 메일 보내기, 로그인 상태의 서버 문의와 삭제.
// 세션과 문의 API는 모두 목으로 응답한다. 메일 링크는 클릭하지 않고 href만 확인한다.
const user = { id: "u-1", email: "jiwon@example.com", display: "jiwon", has_usable_password: false };
const SUPPORT_EMAIL = "b01038674869@gmail.com";
const ANSWERED_ID = "0193aaaa-0000-7000-8000-000000000001";
const CREATED_ID = "0193bbbb-0000-7000-8000-000000000002";

async function mockSession(page, session) {
  await page.route("**/_allauth/browser/v1/auth/session", (route) =>
    route.fulfill({ status: session.status === 502 ? 502 : 200, contentType: session.html ? "text/html" : "application/json", body: session.html ? "<html>bad gateway</html>" : JSON.stringify(session) }),
  );
}

const signedOut = { status: 401, data: {}, meta: { is_authenticated: false } };
const signedIn = { status: 200, data: { user }, meta: { is_authenticated: true } };

test.describe("FAQ (로그아웃)", () => {
  test.beforeEach(async ({ page }) => {
    await mockSession(page, signedOut);
  });

  test("검색은 AND로 찾고 결과 수를 알리며 일치한 부분을 강조한다", async ({ page }) => {
    await page.goto("/help");
    const search = page.getByRole("searchbox", { name: "질문 검색" });

    await search.fill("첨부 파일");
    await expect(page.locator(".help-status")).toHaveText(/‘첨부 파일’ 검색 결과 \d+개/);
    await expect(page.locator("#faq-attachments")).toBeVisible();
    await expect(page.locator("#faq-attachments mark.help-hit").first()).toBeVisible();

    await search.fill("자동작성");
    await expect(page.locator(".help-status")).toHaveText(/검색 결과 [1-9]\d*개/);
  });

  test("분류 칩은 aria-pressed로 상태를 알리고 그 분류만 보여 준다", async ({ page }) => {
    await page.goto("/help");
    const chip = page.getByRole("button", { name: /^일본 채용/ });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".faq-entry")).toHaveCount(2);
  });

  test("찾지 못하면 문의하기 버튼이 제목을 채우고 제목 칸에 포커스를 준다", async ({ page }) => {
    await page.goto("/help");
    await page.getByRole("searchbox", { name: "질문 검색" }).fill("없는질문xyz");
    await expect(page.getByText("‘없는질문xyz’에 맞는 질문을 찾지 못했어요.")).toBeVisible();
    await page.getByRole("button", { name: "문의하기", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "제목" })).toHaveValue("없는질문xyz");
    await expect(page.getByRole("textbox", { name: "제목" })).toBeFocused();
  });

  test("#faq-<id> 링크는 그 항목을 펼치고, 옛 /guide#faq는 고객센터 FAQ로 이어진다", async ({ page }) => {
    await page.goto("/help#faq-storage");
    await expect(page.locator("#faq-storage details")).toHaveAttribute("open", "");

    await page.goto("/guide#faq");
    await expect(page.getByRole("link", { name: "자주 묻는 질문 보기" })).toHaveAttribute("href", "/help#faq");
    await expect(page.getByRole("navigation").getByRole("link", { name: "고객센터", exact: true }).first()).toHaveAttribute("href", "/help");
  });

  test("로그아웃 상태의 메일 보내기는 서버를 부르지 않고 mailto 링크를 만든다", async ({ page }) => {
    const calls = [];
    await page.route("**/api/v1/support/**", (route) => {
      calls.push(route.request().method());
      return route.abort();
    });
    await page.goto("/help");

    const mailLink = page.getByRole("link", { name: "메일 앱으로 보내기" });
    await mailLink.click();
    await expect(page.getByText("분류를 골라 주세요.")).toBeVisible();
    await expect(page.getByText("내용을 적어 주세요.")).toBeVisible();

    await page.getByRole("combobox", { name: "분류" }).click();
    await page.getByRole("option", { name: "계정·보안·탈퇴" }).click();
    await page.getByRole("textbox", { name: "제목" }).fill("탈퇴 후 재가입");
    await page.getByRole("textbox", { name: "내용" }).fill("첫 줄입니다 길게\n둘째 줄입니다 길게");

    const href = await mailLink.getAttribute("href");
    const url = new URL(href);
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe(SUPPORT_EMAIL);
    expect(url.searchParams.get("subject")).toBe("[intro 문의] 계정·보안·탈퇴 · 탈퇴 후 재가입");
    expect(url.searchParams.get("body")).toContain("\r\n둘째 줄입니다 길게");

    await expect(page.locator(".mail-address")).toContainText(SUPPORT_EMAIL);
    await expect(page.getByRole("button", { name: "주소 복사" })).toBeVisible();
    expect(calls).toEqual([]);
  });

  test("서버에 연결할 수 없으면 안내와 메일 링크를 보이고 내 문의는 없다", async ({ page }) => {
    await mockSession(page, { status: 502, html: true });
    await page.goto("/help");
    await expect(page.getByText("지금은 문의 서버에 연결할 수 없어")).toBeVisible();
    await expect(page.getByRole("link", { name: "메일 앱으로 보내기" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /내 문의/ })).toHaveCount(0);
  });
});

test.describe("고객센터 (로그인)", () => {
  test("내 문의: 목록, 펼치기, 보내기, 삭제", async ({ page }) => {
    await mockSession(page, signedIn);
    const posts = [];
    const deletes = [];
    const answered = {
      id: ANSWERED_ID,
      category: "resume",
      subject: "저장 위치",
      body: "이력서는 어디에 저장되나요?",
      lang: "ko",
      status: "answered",
      answer: "계정에 암호화해 저장해요.",
      created_at: "2026-12-01T09:00:00+09:00",
      answered_at: "2026-12-02T10:00:00+09:00",
    };
    await page.route("**/api/v1/support/inquiries", (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([answered]) });
      }
      posts.push(JSON.parse(request.postData() ?? "{}"));
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: CREATED_ID,
          category: "autofill",
          subject: "자동 작성 문의",
          body: "빈칸 자동 작성이 안 돼요",
          lang: "ko",
          status: "open",
          answer: "",
          created_at: "2026-12-07T09:00:00+09:00",
          answered_at: null,
        }),
      });
    });
    await page.route(`**/api/v1/support/inquiries/${ANSWERED_ID}`, (route) => {
      deletes.push(route.request().method());
      return route.fulfill({ status: 204, body: "" });
    });

    await page.goto("/help");
    const mine = page.locator("#my-inquiries");
    await expect(mine.getByText("답변 완료", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "메일 앱으로 보내기" })).toHaveCount(0);

    await mine.getByText("저장 위치").click();
    await expect(mine.getByText("계정에 암호화해 저장해요.")).toBeVisible();

    await page.getByRole("combobox", { name: "분류" }).click();
    await page.getByRole("option", { name: "채용 사이트 자동 작성" }).click();
    await page.getByRole("textbox", { name: "제목" }).fill("자동 작성 문의");
    await page.getByRole("textbox", { name: "내용" }).fill("빈칸 자동 작성이 안 돼요");
    await page.getByRole("button", { name: "문의 보내기" }).click();

    await expect(page.getByRole("status").filter({ hasText: "문의를 접수했어요" })).toBeVisible();
    expect(posts).toEqual([{ category: "autofill", subject: "자동 작성 문의", body: "빈칸 자동 작성이 안 돼요", lang: "ko" }]);
    await expect(page.getByRole("textbox", { name: "제목" })).toHaveValue("");
    await expect(mine.locator("li").first()).toContainText("접수");

    await page.getByRole("button", { name: "이 문의 삭제" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "삭제", exact: true }).click();
    await expect(mine.getByText("저장 위치")).toHaveCount(0);
    expect(deletes).toEqual(["DELETE"]);
  });

  test("문의가 너무 많으면 429 알림과 메일 링크를 보여 준다", async ({ page }) => {
    await mockSession(page, signedIn);
    await page.route("**/api/v1/support/inquiries", (route) => {
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ detail: "limited" }) });
    });
    await page.goto("/help");
    await page.getByRole("combobox", { name: "분류" }).click();
    await page.getByRole("option", { name: "계정·보안·탈퇴" }).click();
    await page.getByRole("textbox", { name: "제목" }).fill("연속 문의");
    await page.getByRole("textbox", { name: "내용" }).fill("열 글자 이상 적은 내용입니다");
    await page.getByRole("button", { name: "문의 보내기" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "문의를 너무 자주 보냈어요" })).toBeVisible();
    await expect(page.getByRole("link", { name: "메일 앱으로 보내기" })).toBeVisible();
  });
});
