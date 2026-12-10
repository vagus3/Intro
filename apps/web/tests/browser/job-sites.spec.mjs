import { expect, test } from "@playwright/test";

const first = {connection:"one", host:"www.wanted.co.kr", title:"첫 번째 공고", path:"/apply/1"};
const second = {connection:"two", host:"www.wanted.co.kr", title:"두 번째 공고", path:"/apply/2"};

// Use the extension's public message contract and a synthetic résumé, without external logins.
async function openDirectory(page, targets) {
  await page.addInitScript(initial => {
    localStorage.setItem("intro.resume.source.v1", JSON.stringify({body:"테스트용 자기소개입니다."}));
    const bridge = window.testBridge = {targets:initial, calls:[], launch:null};
    window.addEventListener("intro-form-request", event => {
      const {id, request} = event.detail;
      bridge.calls.push(request);
      let result = {};
      // 실제 확장은 매번 새 배열을 돌려준다. 같은 배열을 재사용하면 목록 변화가 화면에 반영되지 않는다.
      if (request.op === "status") result.targets = [...bridge.targets];
      if (request.op === "launch") bridge.launch = request;
      if (request.op === "read") result = {connection:request.connection, fields:[
        {key:"intro", kind:"body", label:"자기소개서 본문", value:"", max:300},
        {key:"name", kind:"name", label:"이름", value:"기존 이름", max:20},
      ]};
      if (request.op === "apply") result.applied = request.changes.map(change=>change.key);
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id,...result}}));
    });
  }, targets);
  await page.goto("/job-sites");
}

function operations(page) {
  return page.evaluate(() => window.testBridge.calls.filter(call => call.op !== "status"));
}

test("동의를 취소하면 지원서를 읽거나 수정하지 않고, 다시 동의하면 선택한 공고만 작성한다", async ({page}) => {
  await openDirectory(page, [first, second]);
  const card = page.getByRole("article", {name:"원티드"});
  const write = card.getByRole("button", {name:"원티드 지원서 작성"});
  await expect(write).toBeDisabled();
  await card.getByRole("combobox").click();
  await card.getByRole("option", {name:/두 번째 공고/}).click();
  await write.click();
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await expect(consent).toContainText("두 번째 공고 · www.wanted.co.kr/apply/2");
  await consent.getByRole("button", {name:"취소", exact:true}).click();
  await expect(consent).toBeHidden();
  expect(await operations(page)).toEqual([]);

  await write.click();
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect(card.getByRole("status")).toContainText("1개 입력, 기존 답변 1개 유지");
  const calls = await operations(page);
  expect(calls.map(call=>[call.op,call.connection])).toEqual([["read","two"],["apply","two"],["open","two"]]);
  expect(calls[1].changes).toEqual([{key:"intro",before:"",after:"테스트용 자기소개입니다."}]);
});

test("처음 연 사이트는 해당 요청에서 연결한 지원서가 준비된 뒤 작성한다", async ({page}) => {
  await openDirectory(page, []);
  const card = page.getByRole("article", {name:"사람인"});
  const write = card.getByRole("button", {name:"사람인 지원서 작성"});
  const launchDialog = page.getByRole("dialog", {name:"채용 사이트를 열까요?"});
  await write.click();
  await expect(launchDialog).toContainText("사람인(saramin.co.kr)");
  await page.keyboard.press("Escape");
  await expect(launchDialog).toBeHidden();
  expect(await operations(page)).toEqual([]);
  await write.click();
  await launchDialog.getByRole("button", {name:"동의하고 사이트 열기"}).click();
  await expect.poll(()=>page.evaluate(()=>window.testBridge.launch?.siteId)).toBe("saramin");
  await page.evaluate(target => {
    window.testBridge.targets.push(target);
    window.dispatchEvent(new Event("intro-forms-changed"));
  }, first);
  await expect(card.getByRole("button", {name:"대기 취소"})).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => {
    const bridge = window.testBridge;
    bridge.targets.push({siteId:"saramin",launchId:bridge.launch.launchId,connection:"new",host:"company.example",path:"/apply",title:"기업 지원서"});
    window.dispatchEvent(new Event("intro-forms-changed"));
  });
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await expect(consent).toContainText("기업 지원서 · company.example/apply");
  expect((await operations(page)).map(call => call.op)).toEqual(["launch"]);
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect(card.getByRole("status")).toContainText("1개 입력");
  const calls = await operations(page);
  expect(calls.slice(1).map(call => [call.op, call.connection])).toEqual([["read","new"],["apply","new"],["open","new"]]);
});

test("실제 예시 양식에서 취소하면 값이 유지되고 동의하면 빈칸에만 입력 이벤트가 발생한다", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("intro.resume.source.v1", JSON.stringify({
      motivation:"제품 사용성을 개선하고 싶습니다.",
      body:"사용자 의견을 바탕으로 서비스를 개발했습니다.",
    }));
  });
  await page.goto("/apply-assist");
  await page.getByRole("button", {name:"자소서형 예시"}).click();
  const sample = page.frameLocator('iframe[title="대상 지원서 예시"]');
  const motivation = sample.getByLabel(/지원 동기/);
  const statement = sample.getByLabel("자기소개서 본문");
  const project = sample.getByLabel(/프로젝트 경험/);
  const strength = sample.getByLabel(/발휘할 수 있는 역량/);
  await expect(project).toHaveValue("대시보드를 개선한 경험이 있습니다.");
  await strength.fill("직접 작성해 둔 역량 답변입니다.");
  // fill 뒤 포커스가 빠질 때의 change 이벤트가 아래 이벤트 기록에 섞이지 않게 먼저 끝낸다.
  await strength.blur();
  await motivation.evaluate(node => {
    const doc = node.ownerDocument;
    doc.testEvents = [];
    for (const type of ["input", "change", "pointermove", "click", "submit"]) {
      doc.addEventListener(type, event => doc.testEvents.push([event.type, event.target.id]));
    }
  });
  const fill = page.getByRole("button", {name:"빈칸 자동 작성"});
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  // Keep the test driver's mouse still while observing the form's pointer events.
  await fill.press("Enter");
  await consent.getByRole("button", {name:"취소", exact:true}).press("Enter");
  await expect(motivation).toHaveValue("");
  await expect(statement).toHaveValue("");
  expect(await motivation.evaluate(node => node.ownerDocument.testEvents)).toEqual([]);
  await fill.press("Enter");
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).press("Enter");
  await expect(motivation).toHaveValue("제품 사용성을 개선하고 싶습니다.");
  await expect(statement).toHaveValue("사용자 의견을 바탕으로 서비스를 개발했습니다.");
  await expect(project).toHaveValue("대시보드를 개선한 경험이 있습니다.");
  await expect(strength).toHaveValue("직접 작성해 둔 역량 답변입니다.");
  const events = await motivation.evaluate(node => node.ownerDocument.testEvents);
  expect(events).toHaveLength(4);
  for (const id of ["why", "intro"]) {
    expect(events.filter(([, fieldId]) => fieldId === id).map(([type]) => type)).toEqual(["input","change"]);
  }
});

test("공고별 이력서: 지원서 제목의 회사로 먼저 골라 두고, 그 문구로 채운다(기본 이력서로 바꿀 수 있음)", async ({page}) => {
  const hanbit = {connection:"hb", host:"www.wanted.co.kr", title:"[한빛테크] 프론트엔드 지원서", path:"/apply/hb"};
  await page.addInitScript(() => {
    localStorage.setItem("intro.resume.variants.v1", JSON.stringify({variants:[{
      id:"v-hanbit", posting:"hanbit-frontend", company:"한빛테크", role:"프론트엔드", order:[], body:"한빛테크용 자기소개입니다.",
      motivation:"", results:{}, tips:{}, created:"2026-12-09T00:00:00Z", updated:"2026-12-09T00:00:00Z",
    }]}));
  });
  await openDirectory(page, [hanbit]);
  const card = page.getByRole("article", {name:"원티드"});
  const consent = page.getByRole("dialog", {name:"지원서 자동 작성에 동의할까요?"});
  await card.getByRole("button", {name:"원티드 지원서 작성"}).click();
  await expect(consent.getByRole("radio", {name:/공고별 이력서 · 한빛테크 · 프론트엔드/})).toBeChecked();
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect(card.getByRole("status")).toContainText("공고별 이력서: 한빛테크");
  let calls = await operations(page);
  expect(calls.find(call => call.op === "apply").changes).toEqual([{key:"intro", before:"", after:"한빛테크용 자기소개입니다."}]);

  await page.evaluate(() => { window.testBridge.calls.length = 0; });
  await card.getByRole("button", {name:"원티드 지원서 작성"}).click();
  await consent.getByRole("radio", {name:/^기본 이력서/}).check();
  await consent.getByRole("button", {name:"동의하고 자동 작성"}).click();
  await expect.poll(async () => (await operations(page)).some(call => call.op === "apply")).toBe(true);
  calls = await operations(page);
  expect(calls.find(call => call.op === "apply").changes).toEqual([{key:"intro", before:"", after:"테스트용 자기소개입니다."}]);
});
