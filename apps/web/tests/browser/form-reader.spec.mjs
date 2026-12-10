import { expect, test } from "@playwright/test";

// 확장이 지원서 탭에서 쓰는 양식 읽기(public/bridge/form.js)를 어느 사이트 양식에서든 쓸 수 있는지 본다.
// <label>이 없는 칸, name·id만 있는 칸, 서식 있는 편집기(contenteditable), 열린 shadow DOM.

async function load(page, html, setup) {
  await page.setContent(`<!doctype html><html lang="ko"><body>${html}</body></html>`);
  if (setup) await page.evaluate(setup);
  await page.addScriptTag({path: "public/bridge/form.js"});
}
const read = page => page.evaluate(() => accessIntroForm({op: "read"}));
const byKind = (result, kind) => result.fields.filter(field => field.kind === kind);

test("이름표가 없는 칸은 바로 앞 글자나 칸을 감싼 상자의 제목으로 찾는다", async ({page}) => {
  await load(page, `
    <form>
      <div class="field"><div class="title">이름 <span>*</span></div><div class="control"><input id="a1"></div></div>
      <div class="field"><p>이메일</p><input id="a2"></div>
      <section><h3>기본 정보</h3><div><input id="a3" placeholder="휴대폰 번호"></div></section>
      <div class="question"><strong>지원 동기 (공백 포함 500자 이내)</strong><textarea id="a4"></textarea></div>
      <div class="row"><span>검색</span><input id="a5"></div>
    </form>`);
  const result = await read(page);
  expect(result.fields.map(field => field.kind).sort()).toEqual(["email", "motivation", "name", "phone"]);
  expect(byKind(result, "name")[0].label).toBe("이름 *");
  expect(byKind(result, "phone")[0].label).toBe("휴대폰 번호");  // 구역 제목('기본 정보') 대신 안내 문구
  expect(byKind(result, "motivation")[0].max).toBe(500);
  expect(result.lang).toBe("ko");
});

test("name·id만 있는 칸도 알아본다(마지막 단서)", async ({page}) => {
  await load(page, `
    <input name="applicant_email">
    <input id="firstName">
    <input name="lastName">
    <input name="q_17">`);
  const kinds = (await read(page)).fields.map(field => field.kind).sort();
  expect(kinds).toEqual(["email", "familyName", "givenName"]);
});

test("서식 있는 편집기도 빈칸이면 채우고, 이미 쓴 편집기는 건드리지 않는다", async ({page}) => {
  await load(page, `
    <div><label id="l1">자기소개 (1000자)</label><div contenteditable="true" aria-labelledby="l1" id="e1"><p><br></p></div></div>
    <div><div>지원 동기</div><div contenteditable="true" id="e2"><p>이미 쓴 답</p></div></div>`);
  const result = await read(page);
  const [body] = byKind(result, "body");
  const [motivation] = byKind(result, "motivation");
  expect(body).toMatchObject({label: "자기소개 (1000자)", max: 1000, value: ""});
  expect(motivation.value).toBe("이미 쓴 답");
  const reply = await page.evaluate(changes => accessIntroForm({op: "apply", changes}), [
    {key: body.key, before: "", after: "물류 대시보드를 맡았습니다.\n첫 화면을 1.6초로 줄였습니다."},
    {key: motivation.key, before: "", after: "덮어쓰기"},
  ]);
  expect(reply).toEqual({applied: [body.key], skipped: [motivation.key]});
  await expect(page.locator("#e1")).toContainText("물류 대시보드를 맡았습니다.");
  await expect(page.locator("#e1")).toContainText("첫 화면을 1.6초로 줄였습니다.");
  await expect(page.locator("#e2")).toHaveText("이미 쓴 답");
});

test("열린 shadow DOM 안의 칸도 읽고 채운다", async ({page}) => {
  await load(page, `<div id="host"></div>`, () => {
    const root = document.getElementById("host").attachShadow({mode: "open"});
    root.innerHTML = `<label for="s1">이메일</label><input id="s1"><div><span>전화번호</span><input id="s2"></div>`;
  });
  const result = await read(page);
  expect(result.fields.map(field => field.kind).sort()).toEqual(["email", "phone"]);
  const [email] = byKind(result, "email");
  const reply = await page.evaluate(change => accessIntroForm({op: "apply", changes: [change]}), {key: email.key, before: "", after: "jiwon@example.com"});
  expect(reply.applied).toEqual([email.key]);
  expect(await page.evaluate(() => document.getElementById("host").shadowRoot.getElementById("s1").value)).toBe("jiwon@example.com");
});

test("비밀번호가 있는 양식(로그인)과 숨긴 칸은 읽지 않는다", async ({page}) => {
  await load(page, `
    <form><div>이메일</div><input id="login-email"><input type="password"></form>
    <div hidden><div>이름</div><input></div>
    <div><div>이름</div><input id="visible-name"></div>`);
  const result = await read(page);
  expect(result.fields.map(field => field.kind)).toEqual(["name"]);
});
