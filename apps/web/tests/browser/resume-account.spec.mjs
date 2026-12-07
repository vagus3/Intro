import { expect, test } from "@playwright/test";

// 이력서 계정 저장: 로그아웃 상태의 브라우저 저장, 로그인 뒤 서버 저장, 로그인 전 사본 올리기, 충돌, 불러오기 실패.
// 세션과 서버 문서 API는 페이지 안에서 흉내 낸다(실제 로그인·DB 없이).
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};
const signedIn = {status:200, data:{user}, meta:{is_authenticated:true}};
const signedOut = {status:401, data:{}, meta:{is_authenticated:false}};
const storageKey = "intro.resume.source.v1";

function serverDocs(initial) {
  const state = {docs: {source:{version:0, data:null}, ja:{version:0, data:null}}, saves:[], gets:0, failGet:false, ...initial};
  return state;
}

async function mockAccount(page, state, session = signedIn) {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify(session),
  }));
  await page.route("**/api/v1/vault/resume/*", async route => {
    const request = route.request();
    const kind = request.url().split("/").pop();
    const doc = state.docs[kind] ?? {version:0, data:null};
    if (request.method() === "GET") {
      state.gets++;
      if (state.failGet && kind === "source") return route.fulfill({status:500, contentType:"application/json", body:JSON.stringify({detail:"서버 오류"})});
      return route.fulfill({status:200, contentType:"application/json", body:JSON.stringify({kind, version:doc.version, data:doc.data, updated_at:null})});
    }
    const body = request.postDataJSON();
    state.saves.push({kind, version:body.version, data:body.data, owner:request.headers()["x-intro-owner"]});
    if (body.version !== doc.version) return route.fulfill({status:409, contentType:"application/json", body:JSON.stringify({detail:"version_conflict"})});
    state.docs[kind] = {version:doc.version + 1, data:body.data};
    return route.fulfill({status:200, contentType:"application/json", body:JSON.stringify({kind, version:doc.version + 1, data:body.data, updated_at:null})});
  });
}

test("로그아웃 상태: 입력은 이 브라우저에 자동 저장되고 서버로 보내지 않는다", async ({page}) => {
  const state = serverDocs();
  await mockAccount(page, state, signedOut);
  await page.goto("/dashboard");
  await page.getByLabel("영문 이름(First name)", {exact:true}).fill("Jiwon");
  await page.getByLabel("영문 성(Last name)", {exact:true}).fill("Kim");
  await expect(page.locator(".index-save")).toContainText("브라우저에 자동 저장");
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toContain("\"nameEnFamily\":\"Kim\"");
  expect(state.saves).toEqual([]);
});

test("로그인 상태: 서버 문서를 불러오고, 입력은 디바운스 뒤 기준 버전과 함께 저장되며 localStorage는 바뀌지 않는다", async ({page}) => {
  const state = serverDocs({docs:{source:{version:3, data:{name:"김지원", entries:[]}}, ja:{version:0, data:null}}});
  await mockAccount(page, state);
  await page.goto("/dashboard");
  await expect(page.getByLabel("이름", {exact:true})).toHaveValue("김지원");
  await page.getByLabel("영문 이름(First name)", {exact:true}).fill("Jiwon");
  await page.getByLabel("영문 성(Last name)", {exact:true}).fill("Kim");
  await expect(page.locator(".index-save")).toContainText("계정에 저장됨");
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toMatchObject({kind:"source", version:3, owner:"u-1"});
  expect(state.saves.at(-1).data.nameEnGiven).toBe("Jiwon");
  expect(state.saves.at(-1).data.nameEnFamily).toBe("Kim");
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
});

test("로그인 전 사본: 누르기 전에는 올리지 않고, 올린 뒤에는 이 브라우저의 사본을 지운다", async ({page}) => {
  const local = JSON.stringify({name:"김지원", entries:[]});
  await page.addInitScript(([key, value]) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem(key, value);
      sessionStorage.setItem("seeded", "1");
    }
  }, [storageKey, local]);
  const state = serverDocs();
  await mockAccount(page, state);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", {name:"로그인 전에 이 브라우저에 쓴 이력서가 있어요"})).toBeVisible();
  expect(state.saves).toEqual([]);

  await page.getByRole("button", {name:"계정에 올리기"}).click();
  await expect.poll(() => state.saves.length).toBeGreaterThan(0);
  expect(state.saves[0]).toMatchObject({kind:"source", version:0});
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
});

test("충돌: 다른 기기에서 먼저 바뀌면 알리고, 이 화면 내용으로 저장하기를 확인한 뒤 새 버전으로 저장한다", async ({page}) => {
  const state = serverDocs({docs:{source:{version:1, data:{name:"김지원", entries:[]}}, ja:{version:0, data:null}}});
  await mockAccount(page, state);
  await page.goto("/dashboard");
  await expect(page.getByLabel("이름", {exact:true})).toHaveValue("김지원");

  // 다른 기기가 먼저 저장한다.
  state.docs.source = {version:2, data:{name:"다른 기기", entries:[]}};
  await page.getByLabel("영문 이름(First name)", {exact:true}).fill("Jiwon");
  await page.getByLabel("영문 성(Last name)", {exact:true}).fill("Kim");
  await expect(page.getByRole("alert").filter({hasText:"다른 기기나 탭에서 이력서가 먼저 바뀌었어요"})).toBeVisible();
  expect(state.saves.at(-1)).toMatchObject({version:1});

  await page.getByRole("button", {name:"이 화면 내용으로 저장", exact:true}).click();
  await page.getByRole("dialog").getByRole("button", {name:"이 화면 내용으로 저장", exact:true}).click();
  await expect.poll(() => state.saves.at(-1)?.version).toBe(2);
  expect(state.docs.source.version).toBe(3);
  expect(state.docs.source.data.nameEnGiven).toBe("Jiwon");
  expect(state.docs.source.data.nameEnFamily).toBe("Kim");
  await expect(page.locator(".index-save")).toContainText("계정에 저장됨");
});

test("불러오기 실패: 편집 칸을 그리지 않고 저장도 하지 않으며, 다시 시도로 회복한다", async ({page}) => {
  const state = serverDocs({failGet:true, docs:{source:{version:1, data:{name:"김지원", entries:[]}}, ja:{version:0, data:null}}});
  await mockAccount(page, state);
  await page.goto("/dashboard");
  await expect(page.getByRole("alert").filter({hasText:"계정에 저장된 이력서를 불러오지 못했어요"})).toBeVisible();
  await expect(page.getByLabel("자기소개서 본문")).toHaveCount(0);
  expect(state.saves).toEqual([]);

  state.failGet = false;
  await page.getByRole("button", {name:"다시 시도", exact:true}).click();
  await expect(page.getByLabel("이름", {exact:true})).toHaveValue("김지원");
  expect(state.saves).toEqual([]);
});
