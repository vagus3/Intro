import { expect, test } from "@playwright/test";

// 작업실 '경험으로 초안 쓰기': 로그인하면 내 이력서 경험으로 서버 AI 초안(/api/v1/ai/draft, 저장 안 함),
// 로그인하지 않으면 예시 초안. 서버는 페이지 안에서 흉내 낸다.
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const json = body => ({status:200, contentType:"application/json", body:JSON.stringify(body)});
const resume = {
  profile: {name:"김지원"},
  entries: [
    {id:"e1", kind:"career", title:"물류 스타트업 인턴", role:"프론트엔드", period:"2025.07 – 2025.12", action:"가상 스크롤과 메모이제이션 적용", result:"첫 화면 4.2초 → 1.6초", links:[]},
    {id:"e2", kind:"education", title:"한빛대학교", role:"", period:"", action:"", result:"", links:[]},
  ],
};

async function mockSignedIn(page, {draft} = {}) {
  const calls = [];
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json({status:200, data:{user}, meta:{is_authenticated:true}})));
  await page.route("**/api/v1/vault/resume/*", route => {
    const kind = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill(json({kind, version:kind === "source" ? 1 : 0, data:kind === "source" ? resume : null, updated_at:null}));
  });
  await page.route("**/api/v1/vault/bank/*", route => {
    const kind = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill(json({kind, version:0, data:null, updated_at:null}));
  });
  await page.route("**/api/v1/ai/draft", route => {
    calls.push(route.request().postDataJSON());
    if (draft === "limit") return route.fulfill({status:429, contentType:"application/json", body:JSON.stringify({detail:"무료 AI는 하루 5회까지예요.", code:"daily_limit", plan:"free"})});
    const done = {text:"배차 화면을 1.6초로 줄인 경험으로 지원했습니다.", counts:{chars_with_spaces:27}, status:null, cited_item_ids:["entry:e1"], provider:"basic"};
    const body = `event: delta\ndata: ${JSON.stringify({text:"배차 화면을 "})}\n\nevent: delta\ndata: ${JSON.stringify({text:"1.6초로"})}\n\nevent: done\ndata: ${JSON.stringify(done)}\n\n`;
    return route.fulfill({status:200, contentType:"text/event-stream; charset=utf-8", body});
  });
  return calls;
}

test("로그인하면 내 이력서 경력으로 서버 AI 초안을 쓰고, 근거와 함께 보여 준다", async ({page}) => {
  const calls = await mockSignedIn(page);
  await page.goto("/applications/hanbit-frontend", {waitUntil:"networkidle"});
  await page.locator("#generate-draft").click();
  const panel = page.getByRole("region", {name:"AI 초안"});
  await expect(panel).toContainText("배차 화면을 1.6초로 줄인 경험으로 지원했습니다.");
  await expect(panel).toContainText("초안이 준비됐어요");
  await expect(panel).toContainText("근거: 물류 스타트업 인턴");
  expect(calls).toHaveLength(1);
  expect(calls[0].items).toEqual([{id:"entry:e1", title:"물류 스타트업 인턴", situation:"", task:"", action:"가상 스크롤과 메모이제이션 적용", result:"첫 화면 4.2초 → 1.6초"}]);
  expect(calls[0].question).toMatchObject({prompt:expect.stringContaining("한빛테크"), limit_max:700, limit_basis:"with_spaces"});
  expect(calls[0].posting.company).toBe("한빛테크");
  expect(calls[0].posting.site).toBe("saramin");  // 서버가 그 사이트의 양식 기준을 프롬프트에 넣는다
  await panel.getByRole("button", {name:"이 초안 적용"}).click();
});

test("AI 한도에 걸리면 서버 안내를 보여 주고 초안 칸을 닫는다", async ({page}) => {
  await mockSignedIn(page, {draft:"limit"});
  await page.goto("/applications/hanbit-frontend", {waitUntil:"networkidle"});
  await page.locator("#generate-draft").click();
  await expect(page.getByRole("status").filter({hasText:"무료 AI는 하루 5회까지예요."})).toBeVisible();
  await expect(page.getByRole("region", {name:"AI 초안"})).toHaveCount(0);
});

test("로그인하지 않으면 서버를 부르지 않고 예시 초안을 보여 준다", async ({page}) => {
  let called = false;
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json({status:401, data:{}, meta:{is_authenticated:false}})));
  await page.route("**/api/v1/ai/draft", route => { called = true; return route.abort(); });
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/applications/hanbit-frontend", {waitUntil:"networkidle"});
  await page.locator("#generate-draft").click();
  const panel = page.getByRole("region", {name:"AI 초안"});
  await expect(panel).toContainText("예시 초안이에요");
  await expect(panel).toContainText("로그인하면 내 이력서 경험으로 써요");
  expect(called).toBe(false);
});
