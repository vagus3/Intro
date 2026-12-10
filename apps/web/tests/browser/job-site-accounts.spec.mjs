import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// 채용 사이트 가입·로그인 탭. 확장은 공개된 메시지 계약(intro-form-request)으로 흉내 내고, 외부 사이트는 열지 않는다.
const checked = "2026-12-11T05:00:00.000Z";
const LOCAL_KEY = "intro.job-sites.accounts.v1";

async function openAccounts(page, {accounts = [], paired = true} = {}) {
  await page.context().route(url => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url.href), route =>
    route.fulfill({status:200, contentType:"text/html", body:"<!doctype html><title>stub</title>"}));
  await page.addInitScript(({accounts, paired}) => {
    const bridge = window.testBridge = {accounts, calls:[]};
    if (!paired) return;
    window.addEventListener("intro-form-request", event => {
      const {id, request} = event.detail;
      bridge.calls.push(request);
      const result = request.op === "status" ? {targets:[], accounts:[...bridge.accounts]} : {};
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id, ...result}}));
    });
  }, {accounts, paired});
  await page.goto("/job-sites?view=accounts");
}

const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "null"), LOCAL_KEY);
const row = (page, name) => page.getByRole("listitem").filter({has:page.getByRole("heading", {name, exact:true})});

test("확장이 본 로그인 상태를 보여 주고, 가입 페이지 열기·가입했어요 표시를 기록한다", async ({page}) => {
  await openAccounts(page, {accounts:[{siteId:"saramin", session:"in", checked}, {siteId:"workday", session:"in", checked}]});
  await expect(page.getByRole("button", {name:/가입·로그인/})).toHaveAttribute("aria-pressed", "true");
  const saramin = row(page, "사람인");
  await expect(saramin).toContainText("로그인 확인됨");
  await expect(saramin.getByRole("button", {name:"사람인 가입했어요"})).toHaveAttribute("aria-pressed", "true");
  // 사이트 첫 화면에서 확인한 가입·로그인 주소를 바로 연다.
  await expect(saramin.getByRole("link", {name:"사람인 회원가입 (새 탭)"})).toHaveAttribute("href", "https://www.saramin.co.kr/zf_user/member/registration/join");
  await expect(saramin.getByRole("link", {name:"사람인 로그인 (새 탭)"})).toHaveAttribute("href", "https://www.saramin.co.kr/zf_user/auth");
  // 회사마다 계정이 다른 Workday는 기록하지 않고 안내만 한다.
  await expect(row(page, "Workday")).toContainText("회사마다");
  await expect(row(page, "Workday").getByRole("button")).toHaveCount(0);

  // 확인한 가입 주소는 새 탭으로 바로 연다.
  const jobkorea = row(page, "잡코리아");
  const [popup] = await Promise.all([page.waitForEvent("popup"), jobkorea.getByRole("link", {name:"잡코리아 회원가입 (새 탭)"}).click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe("https://www.jobkorea.co.kr/Join/M_Regist");
  await popup.close();
  await expect(jobkorea).toContainText("가입 페이지 열어 봄");

  // 가입과 로그인이 한 화면인 곳은 버튼 하나
  await expect(row(page, "원티드").getByRole("link", {name:"원티드 회원가입·로그인 (새 탭)"})).toHaveAttribute("href", /^https:\/\/id\.wanted\.co\.kr\/login\?/);

  // 주소를 모르는 곳은 첫 화면을 열고 그렇게 안내한다.
  const incruit = row(page, "인크루트");
  await expect(incruit.getByRole("link", {name:"인크루트 사이트 열기 (새 탭)"})).toHaveAttribute("href", "https://www.incruit.com/");
  await expect(incruit).toContainText("첫 화면에서 회원가입하거나 로그인하세요.");
  await incruit.getByRole("button", {name:"인크루트 가입했어요"}).click();
  await expect(incruit).toContainText("가입함");
  await expect(page.getByRole("list", {name:"계정 현황"})).toContainText("2/11곳 가입");

  const saved = await stored(page);
  expect(saved.accounts.map(item => [item.site, item.state, item.session])).toEqual([
    ["saramin", "joined", "in"], ["jobkorea", "opened", ""], ["incruit", "joined", ""],
  ]);
  // 저장 문서에는 상태와 시각만 있다(아이디·비밀번호·쿠키를 담을 칸이 없음).
  expect(new Set(saved.accounts.flatMap(item => Object.keys(item)))).toEqual(new Set(["site", "state", "session", "checked", "updated"]));

  // 다시 누르면 표시를 지운다.
  await incruit.getByRole("button", {name:"인크루트 가입했어요"}).click();
  await expect(incruit).toContainText("아직 안 함");
});

test("로그아웃 상태로 보이면 가입 기록은 남기고 로그아웃 상태를 알린다", async ({page}) => {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [LOCAL_KEY,
    JSON.stringify({accounts:[{site:"doda", state:"joined", session:"", checked:"", updated:"2026-12-10T00:00:00.000Z"}]})]);
  await openAccounts(page, {accounts:[{siteId:"doda", session:"out", checked}]});
  await expect(row(page, "doda")).toContainText("가입함 · 로그아웃 상태");
  await expect(row(page, "doda").getByRole("button", {name:"doda 가입했어요"})).toHaveAttribute("aria-pressed", "true");
});

test("확장이 없으면 직접 표시하도록 안내하고, 탭을 바꿔도 밑줄 링크 없이 버튼으로 보인다", async ({page}) => {
  await openAccounts(page, {paired:false});
  // 개발 서버는 주소의 ?view를 읽기 전 화면(지원서 작성)을 잠깐 함께 내려보낸다. 보이는 패널만 본다.
  await expect(page.getByRole("button", {name:/가입·로그인/})).toHaveAttribute("aria-pressed", "true");
  const panel = page.locator(".account-panel:visible");
  await expect(panel.locator(".account-extension")).toContainText("로그인 상태까지 확인하려면 연결 확장 0.11.0이 필요해요.");
  await expect(page.getByRole("link", {name:"확장 다운로드"})).toHaveAttribute("href", "/bridge/intro-form-bridge.zip");
  const underlined = await panel.locator("a, button, summary").evaluateAll(nodes =>
    nodes.filter(node => getComputedStyle(node).textDecorationLine.includes("underline")).map(node => node.textContent));
  expect(underlined).toEqual([]);

  await page.getByRole("button", {name:"지원서 작성"}).click();
  await expect(page).toHaveURL(/\/job-sites$/);
  await expect(page.getByRole("article", {name:"원티드"})).toBeVisible();
  await expect(panel).toHaveCount(0);
});

// 확장이 채용 사이트 탭에 넣는 함수(worker.js의 introSessionHint)를 그대로 꺼내 시험한다.
const worker = readFileSync(new URL("../../../browser-extension/worker.js", import.meta.url), "utf8");
const start = worker.indexOf("function introSessionHint()");
let depth = 0, end = worker.indexOf("{", start);
for (; end < worker.length; end++) {
  if (worker[end] === "{") depth++;
  if (worker[end] === "}" && --depth === 0) break;
}
const sessionHint = worker.slice(start, end + 1);

for (const [name, html, expected] of [
  ["로그아웃 버튼이 있으면(숨은 메뉴여도) 로그인한 것", `<nav><a href="/me">내 정보</a><ul hidden><li><a href="/logout">로그아웃</a></li></ul></nav>`, "in"],
  ["보이는 로그인 버튼만 있으면 로그아웃한 것", `<header><a href="/join">회원가입</a><a href="/login">로그인</a></header>`, "out"],
  ["일본어 사이트", `<header><button>会員登録/ログイン</button></header>`, "out"],
  ["영어 메뉴의 Sign out", `<div role="menu"><div role="menuitem" aria-label="Sign out">⎋</div></div>`, "in"],
  ["숨은 로그인 버튼만 있으면 알 수 없음", `<a href="/login" style="display:none">로그인</a><p>로그인 후 이용하세요</p>`, ""],
  ["문장 속 단어는 세지 않음", `<a href="/guide">로그아웃 하는 방법 알아보기</a>`, ""],
]) {
  test("로그인 상태 확인: " + name, async ({page}) => {
    await page.setContent(`<!doctype html><html><body>${html}</body></html>`);
    expect(await page.evaluate(source => (0, eval)("(" + source + ")")(), sessionHint)).toBe(expected);
  });
}
