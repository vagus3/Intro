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

const bank = {items:[{
  id:"a1", kind:"activity", title:"교내 해커톤 팀장", detail:"", level:"", category:"external", org:"", period:"2025.05",
  links:[], star:{situation:"기획 방향이 달라 생긴 갈등", task:"", action:"회의로 역할을 나눠 조율", result:"우수상"},
  tags:["협업"], updated:"2026-01-01",
}]};

async function mockSignedIn(page, {draft} = {}) {
  const calls = [];
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json({status:200, data:{user}, meta:{is_authenticated:true}})));
  await page.route("**/api/v1/vault/resume/*", route => {
    const kind = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill(json({kind, version:kind === "source" ? 1 : 0, data:kind === "source" ? resume : null, updated_at:null}));
  });
  await page.route("**/api/v1/vault/bank/*", route => {
    const kind = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill(json({kind, version:kind === "items" ? 1 : 0, data:kind === "items" ? bank : null, updated_at:null}));
  });
  await page.route("**/api/v1/ai/draft", route => {
    calls.push(route.request().postDataJSON());
    if (draft === "limit") return route.fulfill({status:429, contentType:"application/json", body:JSON.stringify({detail:"무료 AI는 하루 5회까지예요.", code:"daily_limit", plan:"free"})});
    const done = {
      text:`배차 화면을 1.6초로 줄인 경험으로 지원했습니다. (${calls.length})`, counts:{chars_with_spaces:27}, status:null,
      cited_item_ids:["entry:e1"], used_item_ids:["entry:e1", "item:a1"],
      evidence:[{id:"entry:e1", reasons:["React", "현장"]}, {id:"item:a1", reasons:["협업"]}], retrieval:"keyword", provider:"basic",
    };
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
  // 이력서 경력이 먼저, 그다음 보관함 활동. 태그는 서버 검색에만 쓴다
  expect(calls[0].items).toEqual([
    {id:"entry:e1", title:"물류 스타트업 인턴", situation:"", task:"", action:"가상 스크롤과 메모이제이션 적용", result:"첫 화면 4.2초 → 1.6초", tags:[]},
    {id:"item:a1", title:"교내 해커톤 팀장", situation:"기획 방향이 달라 생긴 갈등", task:"", action:"회의로 역할을 나눠 조율", result:"우수상", tags:["협업"]},
  ]);
  expect(calls[0].question).toMatchObject({prompt:expect.stringContaining("한빛테크"), limit_max:700, limit_basis:"with_spaces"});
  expect(calls[0].posting).toMatchObject({company:"한빛테크", site:"saramin", required:["React", "TypeScript"]});
  expect(calls[0].posting.talent[0]).toBe("현장 사용자의 불편을 끝까지 파고드는 사람");  // 회사마다 다른 답을 쓰게 하는 인재상
  expect(calls[0].avoid_item_ids).toEqual([]);
  // 서버가 고른 경험과 이유를 근거 칸에 보여 준다
  const picked = page.getByRole("list", {name:"AI가 고른 경험"});
  await expect(picked.getByRole("listitem")).toHaveCount(2);
  await expect(picked.getByRole("listitem").first()).toContainText("초안에 씀");
  await expect(picked.getByRole("listitem").first()).toContainText("React");
  await expect(picked.getByRole("listitem").nth(1)).toContainText("골랐지만 안 씀");
  await expect(page.getByRole("list", {name:"인재상"})).toContainText("접근성을 기본값으로 생각하는 사람");
  await panel.getByRole("button", {name:"이 초안 적용"}).click();
});

test("모든 문항 초안 쓰기: 문항마다 차례로 쓰고, 앞에서 쓴 경험은 피하게 보내며, 문항을 옮겨도 초안이 남는다", async ({page}) => {
  const calls = await mockSignedIn(page);
  await page.goto("/applications/hanbit-frontend", {waitUntil:"networkidle"});
  await page.locator("#generate-all").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("문항 3개의 초안을 차례로 쓸까요?");
  await dialog.getByRole("button", {name:"모든 문항 초안 쓰기"}).click();
  await expect(page.getByRole("status").filter({hasText:"문항 3개의 초안을 만들었어요"})).toBeVisible();
  expect(calls.map(call => call.question.prompt.slice(0, 8))).toHaveLength(3);
  expect(calls[0].avoid_item_ids).toEqual([]);
  expect(calls[1].avoid_item_ids).toEqual(["entry:e1"]);  // 1번 초안이 쓴 경험은 다음 문항에서 피한다
  const nav = page.getByRole("navigation", {name:"문항"});
  await expect(nav.getByText("초안 있음")).toHaveCount(3);
  await nav.getByRole("button", {name:/문항 2/}).click();
  const panel = page.getByRole("region", {name:"AI 초안"});
  await expect(panel).toContainText("(2)");  // 2번 문항의 초안(두 번째 요청)이 그대로 남아 있다
  await panel.getByRole("button", {name:"이 초안 적용"}).click();
  await expect(nav.getByText("초안 있음")).toHaveCount(2);
});

test("로그인하지 않고 모든 문항 초안 쓰기를 누르면 로그인 안내만 보여 준다", async ({page}) => {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json({status:401, data:{}, meta:{is_authenticated:false}})));
  await page.goto("/applications/hanbit-frontend", {waitUntil:"networkidle"});
  await page.locator("#generate-all").click();
  await expect(page.getByRole("status").filter({hasText:"로그인하면 모든 문항의 초안을 한 번에 쓸 수 있어요."})).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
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
