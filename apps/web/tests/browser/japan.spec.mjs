import { expect, test } from "@playwright/test";

// 일본 채용 사이트: 작성 언어 선택, 요청 시 일본어 변환, 일본어판 편집, 일본 ES 예시 양식.
// 확장은 공개 메시지 규약으로, 번역 API는 브라우저 안에서 가로채 흉내 낸다(외부 로그인·AI 호출 없음).
const resume = {
  name:"김지원", email:"jiwon@example.com", body:"테스트용 자기소개입니다.", school:"한빛대학교",
  entries:[{id:"career-main", kind:"career", title:"가온물류", role:"프론트엔드 인턴", period:"", action:"가상 스크롤을 적용했습니다.", result:"", links:[]}],
};
const mynavi = {connection:"jp1", host:"job.mynavi.jp", title:"株式会社テスト エントリーシート", path:"/2028/entry"};
const fields = [
  {key:"sei", kind:"familyName", label:"姓", value:"", max:-1},
  {key:"seikana", kind:"familyKana", label:"セイ", value:"", max:-1},
  {key:"pr", kind:"body", label:"自己PR（400字以内）", value:"", max:400},
  {key:"mail", kind:"email", label:"メールアドレス", value:"", max:-1},
];

async function setup(page, {targets = [mynavi], translate = "ok", japanese = null} = {}) {
  await page.addInitScript(({resume, targets, fields, japanese}) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("intro.resume.source.v1", JSON.stringify(resume));
      if (japanese) localStorage.setItem("intro.resume.ja.v1", JSON.stringify(japanese));
      sessionStorage.setItem("seeded", "1");
    }
    const bridge = window.testBridge = {targets, calls:[]};
    window.addEventListener("intro-form-request", event => {
      const {id, request} = event.detail;
      bridge.calls.push(request);
      let result = {};
      if (request.op === "status") result.targets = [...bridge.targets];
      if (request.op === "read") result = {connection:request.connection, host:"job.mynavi.jp", lang:"ja", fields};
      if (request.op === "apply") result.applied = request.changes.map(change => change.key);
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id, ...result}}));
    });
  }, {resume, targets, fields, japanese});
  const requests = [];
  await page.route("**/api/v1/ai/translate", async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (translate === "login") return route.fulfill({status:403, contentType:"text/html", body:"CSRF"});
    await route.fulfill({json:{items:body.items.map(item => ({key:item.key, text:"日本語：" + item.text})), missing:[], provider:"fake"}});
  });
  return requests;
}

function operations(page) {
  return page.evaluate(() => window.testBridge.calls.filter(call => call.op !== "status"));
}

test("일본 사이트를 나라별로 보여 주고, 일본어를 고르면 변환한 뒤 일본어로 채운다", async ({page}) => {
  const requests = await setup(page);
  await page.goto("/job-sites");
  const korea = page.getByRole("region", {name:"한국 채용 사이트"});
  const japan = page.getByRole("region", {name:"일본 채용 사이트"});
  await expect(korea.getByRole("article")).toHaveCount(4);
  for (const name of ["마이나비", "KOREC", "리쿠나비", "마이나비 전직", "doda"]) await expect(japan.getByRole("article", {name, exact:true})).toBeVisible();
  await expect(japan).toContainText("일본어판이 아직 없어요.");

  const card = japan.getByRole("article", {name:"마이나비", exact:true});
  await card.getByRole("button", {name:"마이나비 지원서 작성"}).click();
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await expect(consent.getByRole("radio", {name:/일본어로 작성/})).toBeChecked();
  await expect(consent).toContainText("일본어판이 아직 없어요. AI가 먼저 일본어로 옮긴 뒤 작성해요");
  await consent.getByRole("button", {name:"동의하고 변환 후 작성"}).click();
  await expect(card.getByRole("status")).toContainText("job.mynavi.jp · 4개 입력");

  // 이름·이메일은 번역 항목에 넣지 않는다(이름은 서버가 가리도록 따로 보낸다).
  expect(requests).toHaveLength(1);
  expect(requests[0].items.map(item => item.key).sort()).toEqual([
    "entry.career-main.action", "entry.career-main.role", "entry.career-main.title", "profile.body", "profile.school"]);
  expect(JSON.stringify(requests[0].items)).not.toContain("jiwon@example.com");
  expect(requests[0].name_target).toBe("キム ジウォン");
  expect(requests[0].target).toBe("ja");
  const apply = (await operations(page)).find(call => call.op === "apply");
  expect(apply.changes).toEqual([
    {key:"sei", before:"", after:"キム"}, {key:"seikana", before:"", after:"キム"},
    {key:"pr", before:"", after:"日本語：테스트용 자기소개입니다."}, {key:"mail", before:"", after:"jiwon@example.com"},
  ]);
  await expect(japan).toContainText("일본어판 7개 항목");
});

test("로그인하지 않아 변환하지 못하면 작성하지 않고, 한국어 원본은 변환 없이 쓴다", async ({page}) => {
  const requests = await setup(page, {translate:"login"});
  await page.goto("/job-sites");
  const card = page.getByRole("article", {name:"마이나비", exact:true});
  const write = card.getByRole("button", {name:"마이나비 지원서 작성"});
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await write.click();
  await consent.getByRole("button", {name:"동의하고 변환 후 작성"}).click();
  await expect(card.getByRole("status")).toContainText("일본어로 변환하지 못해 작성하지 않았어요.");
  await expect(card.getByRole("alert")).toContainText("로그인한 뒤 쓸 수 있어요");
  await expect(card.getByRole("link", {name:"로그인"})).toHaveAttribute("href", "/auth/login?next=%2Fjob-sites");
  expect((await operations(page)).map(call => call.op)).toEqual([]);

  await write.click();
  await consent.getByRole("radio", {name:/한국어 원본으로 작성/}).check();
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).click();
  // 한국어 원본에는 フリガナ가 없어 セイ 칸은 직접 확인으로 남는다.
  await expect(card.getByRole("status")).toContainText("3개 입력, 기존 답변 0개 유지, 직접 확인 1개");
  expect(requests).toHaveLength(1);
  const apply = (await operations(page)).find(call => call.op === "apply");
  expect(apply.changes.find(change => change.key === "pr").after).toBe("테스트용 자기소개입니다.");
});

test("일본어판은 원문이 바뀐 항목을 표시하고, 요청하면 그 항목만 다시 변환한다", async ({page}) => {
  const requests = await setup(page, {targets:[]});
  await page.goto("/dashboard?view=ja");
  await expect(page.getByRole("button", {name:"일본어 지원용"})).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", {name:"일본 지원용 이력서"})).toBeVisible();
  await page.getByRole("button", {name:"한글 이름으로 읽기 제안"}).click();
  await expect(page.getByLabel(/이름\(일본어 표기\)/)).toHaveValue("キム ジウォン");
  const statement = page.getByRole("textbox", {name:/^자기소개 自己PR/});
  await statement.fill("ユーザーの待ち時間を減らす開発者です。");

  await page.getByRole("button", {name:"한국어 원본"}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByLabel("자기소개서 본문").fill("바뀐 자기소개입니다.");
  await page.getByRole("button", {name:/일본어 지원용/}).click();
  await expect(page.getByRole("status").filter({hasText:"원문이 바뀐 항목 1개"})).toBeVisible();
  await expect(page.locator(".translation-row", {has:statement})).toContainText("원문이 바뀌었어요");

  await page.getByRole("button", {name:/일본어로 변환/}).click();
  await page.getByRole("dialog", {name:"AI로 일본어로 변환할까요?"}).getByRole("button", {name:"동의하고 변환"}).click();
  await expect(statement).toHaveValue("日本語：바뀐 자기소개입니다.");
  await expect(page.getByText("제출하기 전에 꼭 확인하세요.")).toBeVisible();
  expect(requests[0].items.map(item => item.key)).toContain("profile.body");
  expect(requests[0].items.map(item => item.key)).not.toContain("profile.name");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("intro.resume.ja.v1")));
  expect(stored.profile.body).toBe("日本語：바뀐 자기소개입니다.");
  expect(stored.profile.kana).toBe("キム ジウォン");
});

test("일본 ES 예시 양식은 일본어판으로 이름·읽기·자기PR을 채운다", async ({page}) => {
  await setup(page, {targets:[], japanese:{
    profile:{name:"キム ジウォン", kana:"キム ジウォン", body:"ユーザーの待ち時間を減らす開発者です。", school:"ハンビッ大学"},
    entries:{}, sources:{},
  }});
  await page.goto("/apply-assist");
  await page.getByRole("button", {name:"일본 ES 예시"}).click();
  await expect(page.getByRole("combobox", {name:"작성 언어"})).toContainText("자동 · 일본어");
  const sample = page.frameLocator('iframe[title="대상 지원서 예시"]');
  await expect(sample.getByLabel("姓")).toBeVisible();
  await page.getByRole("button", {name:"빈칸 자동 작성"}).click();
  await page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"}).getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect(sample.getByLabel("姓")).toHaveValue("キム");
  await expect(sample.getByLabel("名", {exact:true})).toHaveValue("ジウォン");
  await expect(sample.getByLabel("メイ")).toHaveValue("ジウォン");
  await expect(sample.getByLabel("自己PR（400字以内）")).toHaveValue("ユーザーの待ち時間を減らす開発者です。");
  await expect(sample.locator("input[name=university]")).toHaveValue("ハンビッ大学");
});
