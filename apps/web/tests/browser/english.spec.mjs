import { expect, test } from "@playwright/test";

// 영어 공고: 글로벌 채용 양식·공고 제목이 영어인 한국 사이트의 작성 언어, 영문판 변환, 영문 예시 양식, 영문판 화면.
// 확장은 공개 메시지 규약으로, 번역 API는 브라우저 안에서 가로채 흉내 낸다(외부 로그인·AI 호출 없음).
const resume = {
  name:"김지원", nameEnGiven:"Jiwon", nameEnFamily:"Kim", email:"jiwon@example.com", body:"테스트용 자기소개입니다.",
  school:"한빛대학교", motivation:"현장의 대기 시간을 줄이고 싶습니다.",
  entries:[{id:"career-main", kind:"career", title:"가온물류", role:"프론트엔드 인턴", period:"", action:"가상 스크롤을 적용했습니다.", result:"", links:[]}],
};
const greenhouse = {connection:"gh1", host:"job-boards.greenhouse.io", title:"Job Application for Frontend Engineer at Acme", path:"/acme/jobs/1", siteId:"greenhouse"};
const wantedEnglish = {connection:"w1", host:"www.wanted.co.kr", title:"Frontend Engineer (English speaking) | Acme Korea - Wanted", path:"/wd/1"};
const fields = [
  {key:"first", kind:"givenName", label:"First Name", value:"", max:-1},
  {key:"last", kind:"familyName", label:"Last Name", value:"", max:-1},
  {key:"why", kind:"motivation", label:"Why do you want to join us?", value:"", max:-1, maxWords:100},
  {key:"mail", kind:"email", label:"Email", value:"", max:-1},
];

async function setup(page, {targets = [greenhouse], translate = "ok", english = null, profile = {}} = {}) {
  await page.addInitScript(({resume, targets, fields, english}) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("intro.resume.source.v1", JSON.stringify(resume));
      if (english) localStorage.setItem("intro.resume.en.v1", JSON.stringify(english));
      sessionStorage.setItem("seeded", "1");
    }
    const bridge = window.testBridge = {targets, calls:[]};
    window.addEventListener("intro-form-request", event => {
      const {id, request} = event.detail;
      bridge.calls.push(request);
      let result = {};
      if (request.op === "status") result.targets = [...bridge.targets];
      if (request.op === "read") result = {connection:request.connection, host:"job-boards.greenhouse.io", lang:"en", fields};
      if (request.op === "apply") result.applied = request.changes.map(change => change.key);
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id, ...result}}));
    });
  }, {resume:{...resume, ...profile}, targets, fields, english});
  const requests = [];
  await page.route("**/api/v1/ai/translate", async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (translate === "login") return route.fulfill({status:403, contentType:"text/html", body:"CSRF"});
    await route.fulfill({json:{items:body.items.map(item => ({key:item.key, text:"EN: " + item.text})), missing:[], provider:"fake"}});
  });
  return requests;
}

function operations(page) {
  return page.evaluate(() => window.testBridge.calls.filter(call => call.op !== "status"));
}

test("글로벌 채용 사이트를 보여 주고, 영어로 작성하면 영문판으로 옮긴 뒤 영문 이름과 함께 채운다", async ({page}) => {
  const requests = await setup(page);
  await page.goto("/job-sites");
  const global = page.getByRole("region", {name:"해외·글로벌 채용 사이트"});
  for (const name of ["Greenhouse", "Lever", "Workday", "LinkedIn"]) await expect(global.getByRole("article", {name, exact:true})).toBeVisible();
  await expect(global).toContainText("영문판이 아직 없어요.");

  const card = global.getByRole("article", {name:"Greenhouse", exact:true});
  await card.getByRole("button", {name:"Greenhouse 지원서 작성"}).click();
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await expect(consent).toContainText("영어 공고예요. 어떤 언어로 작성할까요?");
  await expect(consent.getByRole("radio", {name:/영어로 작성/})).toBeChecked();
  await consent.getByRole("button", {name:"동의하고 변환 후 작성"}).click();
  await expect(card.getByRole("status")).toContainText("4개 입력");

  expect(requests).toHaveLength(1);
  expect(requests[0].target).toBe("en");
  expect(requests[0].name_target).toBe("Jiwon Kim");
  expect(requests[0].items.map(item => item.key)).not.toContain("profile.name");
  const apply = (await operations(page)).find(call => call.op === "apply");
  expect(apply.changes).toEqual([
    {key:"first", before:"", after:"Jiwon"}, {key:"last", before:"", after:"Kim"},
    {key:"why", before:"", after:"EN: 현장의 대기 시간을 줄이고 싶습니다."}, {key:"mail", before:"", after:"jiwon@example.com"},
  ]);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("intro.resume.en.v1")));
  expect(stored.profile.body).toBe("EN: 테스트용 자기소개입니다.");
  expect(await page.evaluate(() => localStorage.getItem("intro.resume.ja.v1"))).toBeNull();
});

test("한국 사이트라도 공고 제목이 영어면 영어 작성을 먼저 권하고, 로그인이 없으면 작성하지 않는다", async ({page}) => {
  await setup(page, {targets:[wantedEnglish], translate:"login"});
  await page.goto("/job-sites");
  const card = page.getByRole("article", {name:"원티드", exact:true});
  await card.getByRole("button", {name:"원티드 지원서 작성"}).click();
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await expect(consent).toContainText("공고 제목이 영어예요. 어떤 언어로 작성할까요?");
  await expect(consent.getByRole("radio", {name:/영어로 작성/})).toBeChecked();
  await consent.getByRole("button", {name:"동의하고 변환 후 작성"}).click();
  await expect(card.getByRole("status")).toContainText("영어로 변환하지 못해 작성하지 않았어요.");
  await expect(card.getByRole("alert")).toContainText("AI 영어 변환은 로그인한 뒤 쓸 수 있어요");
  expect((await operations(page)).map(call => call.op)).toEqual([]);
});

test("영문 예시 양식은 영문판으로 채우고, 단어 수 제한을 넘는 문장 앞에서 멈춘다", async ({page}) => {
  const long = Array.from({length:12}, (_, index) => "Sentence number " + (index + 1) + " has exactly eight words here.").join(" ");
  await setup(page, {targets:[], english:{profile:{body:"Frontend engineer focused on wait times.", motivation:long, school:"Hanbit University"}, entries:{}, sources:{}}});
  await page.goto("/apply-assist");
  await page.getByRole("button", {name:"영문 지원서 예시"}).click();
  await expect(page.getByRole("combobox", {name:"작성 언어"})).toContainText("자동 · 영어");
  const sample = page.frameLocator('iframe[title="대상 지원서 예시"]');
  await expect(sample.getByLabel("First Name")).toBeVisible();
  await page.getByRole("button", {name:"빈칸 자동 작성"}).click();
  await page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"}).getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect(sample.getByLabel("First Name")).toHaveValue("Jiwon");
  await expect(sample.getByLabel("Last Name")).toHaveValue("Kim");
  await expect(sample.getByLabel("School")).toHaveValue("Hanbit University");
  await expect(sample.getByLabel("Summary (Maximum 1,000 characters)")).toHaveValue("Frontend engineer focused on wait times.");
  const why = await sample.getByLabel("Why do you want to join us? (100 words max)").inputValue();
  const words = why.trim().split(/\s+/).length;
  expect(words).toBeGreaterThan(80);
  expect(words).toBeLessThanOrEqual(100);
  expect(why.endsWith("here.")).toBe(true);
  // 비자 질문 같은 선택 칸은 건드리지 않는다.
  await expect(sample.locator("#sponsorship")).toHaveValue("");
});

test("영문판 화면: 영문 이름이 없으면 한글 이름으로 제안하고, 저장하면 인적 사항에 들어간다", async ({page}) => {
  await setup(page, {targets:[], profile:{nameEnGiven:"", nameEnFamily:""}});
  await page.goto("/dashboard?view=en");
  await expect(page.getByRole("button", {name:"영어 지원용"})).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", {name:"영어 지원용 이력서"})).toBeVisible();
  const name = page.locator(".english-name");
  await expect(name).toContainText("Jiwon");
  await expect(name).toContainText("Kim");
  await expect(page.getByText("한글 이름으로 제안했어요")).toBeVisible();
  await page.getByRole("button", {name:"이 이름으로 저장"}).click();
  await expect(page.getByText("인적 사항에 적은 값을 써요")).toBeVisible();
  await page.getByRole("button", {name:"한국어 원본"}).click();
  await expect(page.getByLabel("영문 이름(First name)", {exact:true})).toHaveValue("Jiwon");
  await expect(page.getByLabel("영문 성(Last name)", {exact:true})).toHaveValue("Kim");
});

test("옛 영문 이름 한 칸은 성과 이름 두 칸으로 나뉘어 보인다", async ({page}) => {
  await setup(page, {targets:[], profile:{nameEnGiven:undefined, nameEnFamily:undefined, nameEn:"Kim Jiwon"}});
  await page.goto("/dashboard");
  await expect(page.getByLabel("영문 이름(First name)", {exact:true})).toHaveValue("Jiwon");
  await expect(page.getByLabel("영문 성(Last name)", {exact:true})).toHaveValue("Kim");
});
