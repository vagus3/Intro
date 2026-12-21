import { expect, test } from "@playwright/test";

// 설정의 에이전트 연결: 토큰 발급(원문은 한 번만), 재인증 요구, 목록, 폐기. API는 페이지 안에서 흉내 낸다.
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const json = (body, status = 200) => ({status, contentType:"application/json", body:JSON.stringify(body)});
const authConfig = {status:200, data:{account:{is_open_for_signup:true, login_by_code_enabled:true}, socialaccount:{providers:[]}, mfa:{supported_types:[]}}};

const row = (over = {}) => ({
  id:"t-1", name:"기존 토큰", prefix:"intro_at_abc123", scopes:["resume:read"],
  created_at:"2026-12-01T00:00:00Z", expires_at:"2099-01-01T00:00:00Z", last_used_at:null, revoked_at:null, ...over,
});

async function mock(page, {tokens = [row()], reauth = false, backups = [], restoreReauth = false} = {}) {
  const state = {tokens: [...tokens], created:[], revoked:[], reauth, backups:[...backups], restored:[], restoreReauth};
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill(json({status:200, data:{user}, meta:{is_authenticated:true}})));
  await page.route("**/_allauth/browser/v1/config", route => route.fulfill(json(authConfig)));
  await page.route("**/api/v1/agent-backups**", async route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill(json(state.backups));
    if (state.restoreReauth) return route.fulfill(json({detail:"reauthentication_required"}, 401));
    const id = new URL(request.url()).pathname.split("/").at(-2);
    state.restored.push(id);
    const found = state.backups.find(backup => backup.id === id);
    state.backups = [{...found, id:"b-new", reason:"restore", token_name:""}, ...state.backups];
    return route.fulfill(json(found));
  });
  await page.route("**/api/v1/agent-tokens**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/agent-tokens", "");
    if (request.method() === "GET") return route.fulfill(json(state.tokens));
    if (request.method() === "POST") {
      if (state.reauth) return route.fulfill(json({detail:"reauthentication_required"}, 401));
      const body = request.postDataJSON();
      state.created.push(body);
      const created = row({id:"t-2", name:body.name, scopes:body.scopes, prefix:"intro_at_zzzzzz"});
      state.tokens = [created, ...state.tokens];
      return route.fulfill(json({...created, token:"intro_at_SECRETSECRETSECRET"}, 201));
    }
    state.revoked.push(path.slice(1));
    state.tokens = state.tokens.map(token => token.id === path.slice(1) ? {...token, revoked_at:"2026-12-21T00:00:00Z"} : token);
    return route.fulfill({status:204});
  });
  return state;
}

test("토큰을 만들면 원문을 한 번 보여 주고 목록에 올라간다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", {name:"에이전트 연결", level:1})).toBeVisible();
  await expect(page.getByText("기존 토큰")).toBeVisible();
  const create = page.getByTestId("agent-token-create");
  await expect(create).toBeDisabled();
  await page.getByLabel("이름", {exact:true}).fill("내 Claude");
  await page.getByLabel(/^경험 보관함 —/).check();
  await page.getByLabel(/전달되는 것을 이해했어요/).check();
  await create.click();
  await expect(page.getByTestId("agent-token-value")).toHaveText("intro_at_SECRETSECRETSECRET");
  expect(state.created).toEqual([{name:"내 Claude", scopes:["resume:read","bank:read"], days:30}]);
  await expect(page.getByText("내 Claude").first()).toBeVisible();
  await page.getByRole("button", {name:"저장했어요"}).click();
  await expect(page.getByTestId("agent-token-value")).toHaveCount(0);
});

test("최근 본인 확인이 없으면 확인 창을 띄운다", async ({page}) => {
  await mock(page, {reauth:true});
  await page.goto("/settings/agent");
  await page.getByLabel("이름", {exact:true}).fill("내 Claude");
  await page.getByLabel(/전달되는 것을 이해했어요/).check();
  await page.getByTestId("agent-token-create").click();
  await expect(page.getByRole("dialog", {name:"본인 확인"})).toBeVisible();
});

test("토큰을 폐기하면 상태가 바뀐다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/settings/agent");
  await page.getByRole("button", {name:"기존 토큰 폐기"}).click();
  await page.getByRole("dialog").getByRole("button", {name:"폐기"}).click();
  await expect(page.getByText("폐기됨")).toBeVisible();
  expect(state.revoked).toEqual(["t-1"]);
});

const backup = (over = {}) => ({id:"b-1", doc_type:"resume:source", version_before:3, reason:"agent", token_name:"내 Claude", created_at:"2026-12-20T00:00:00Z", ...over});

test("수정 권한을 고르면 별도 동의가 있어야 만들 수 있다", async ({page}) => {
  const state = await mock(page);
  await page.goto("/settings/agent");
  await page.getByLabel("이름", {exact:true}).fill("내 Claude");
  await page.getByLabel(/전달되는 것을 이해했어요/).check();
  await page.getByLabel(/^이력서 수정 —/).check();
  const create = page.getByTestId("agent-token-create");
  await expect(create).toBeDisabled();
  await page.getByLabel(/문서를 바꿀 수 있고/).check();
  await create.click();
  await expect(page.getByTestId("agent-token-value")).toBeVisible();
  expect(state.created[0].scopes).toEqual(["resume:read", "resume:write"]);
});

test("에이전트가 바꾸기 전 내용으로 되돌린다", async ({page}) => {
  const state = await mock(page, {backups:[backup()]});
  await page.goto("/settings/agent");
  await expect(page.getByText("내 Claude가 바꾸기 전 내용")).toBeVisible();
  await page.getByRole("button", {name:"이력서 원본 되돌리기"}).click();
  await page.getByRole("dialog").getByRole("button", {name:"되돌리기"}).click();
  await expect(page.getByText(/되돌렸어요/)).toBeVisible();
  expect(state.restored).toEqual(["b-1"]);
  await expect(page.getByText("되돌리기 전 내용", {exact:false}).first()).toBeVisible();
});

test("되돌릴 때 최근 본인 확인이 없으면 확인 창을 띄운다", async ({page}) => {
  await mock(page, {backups:[backup()], restoreReauth:true});
  await page.goto("/settings/agent");
  await page.getByRole("button", {name:"이력서 원본 되돌리기"}).click();
  await page.getByRole("dialog").getByRole("button", {name:"되돌리기"}).click();
  await expect(page.getByRole("dialog", {name:"본인 확인"})).toBeVisible();
});

test("앱으로 연결된 토큰은 앱 이름을 보여 준다", async ({page}) => {
  await mock(page, {tokens:[row({id:"t-9", name:"Claude", client_name:"Claude", prefix:"intro_at_oauth1"})]});
  await page.goto("/settings/agent");
  await expect(page.getByText(/앱 연결\(Claude\)/)).toBeVisible();
});
