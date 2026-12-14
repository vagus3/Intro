import { expect, test } from "@playwright/test";

// 랜딩 머리: 기능별 탭 없이 '서비스 이용하러 가기' 하나로 플랫폼(내 이력서)에 들어간다.
// 로그인·회원가입 링크는 없다(가입 안내는 플랫폼 화면 위 모달: welcome.spec.mjs). 로그인 뒤에는 "계정"이 보인다.
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};

async function mockSession(page, session) {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify(session),
  }));
}

test("로그인 전: 머리에는 서비스 이용하러 가기만 있고 로그인·회원가입 링크와 기능 탭은 없다", async ({page}) => {
  await mockSession(page, {status:401, data:{}, meta:{is_authenticated:false}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard?welcome=1");
  await expect(header.getByRole("link", {name:/로그인|회원가입/})).toHaveCount(0);
  await expect(header.locator('a[href^="/auth/"]')).toHaveCount(0);
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveCount(0);
  await expect(header.getByRole("navigation")).toHaveCount(0);
  for (const name of ["채용 사이트", "지원 현황", "경험 보관함", "공고 가져오기", "요금제"]) {
    await expect(header.getByRole("link", {name, exact:true})).toHaveCount(0);
  }
});

test("로그인 서버에 연결할 수 없을 때도 서비스 이용하러 가기는 그대로 보인다", async ({page}) => {
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard?welcome=1");
  await expect(header.getByRole("link", {name:/로그인|회원가입/})).toHaveCount(0);
});

test("로그인 뒤: 머리에는 계정과 서비스 이용하러 가기가 있다", async ({page}) => {
  await mockSession(page, {status:200, data:{user}, meta:{is_authenticated:true}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard");
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveAttribute("href", "/settings/account");
  await expect(header.getByRole("link", {name:/로그인|회원가입/})).toHaveCount(0);
});

test("머리는 스크롤해도 위에 붙어 있고, 휴대폰에서도 한 줄에 들어간다", async ({page}) => {
  await mockSession(page, {status:401, data:{}, meta:{is_authenticated:false}});
  await page.setViewportSize({width:360, height:740});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.mouse.wheel(0, 900);
  await expect(header).toHaveAttribute("data-scrolled");
  expect((await header.boundingBox()).y).toBe(0);
});

// 푸터(랜딩·요금제 공통): 위 줄은 자주 찾는 곳, 아래 줄은 개인정보처리방침(굵게)·이용약관·문의·사업자 정보.
test("랜딩 푸터: 자주 찾는 곳·정책·문의만 두고, 개인정보처리방침은 굵게 구분한다", async ({page}) => {
  await page.goto("/");
  const footer = page.locator("footer.landing-footer");
  const menu = footer.getByRole("navigation", {name:"푸터 메뉴"});
  await expect(menu.getByRole("link")).toHaveText(["사용 가이드", "요금제", "고객센터"]);
  await expect(menu.getByRole("link", {name:"고객센터", exact:true})).toHaveAttribute("href", "/help");
  // 위 기능 바로가기와 겹치는 글자수 체험, 플랫폼 사이드바에 있는 시스템 설정, 옛 FAQ 앵커는 두지 않는다
  await expect(footer.locator('a[href="#rules"], a[href="/settings/system"], a[href="/guide#faq"]')).toHaveCount(0);
  const policies = footer.getByRole("navigation", {name:"약관 및 정책"});
  const privacy = policies.getByRole("link", {name:"개인정보처리방침", exact:true});
  const terms = policies.getByRole("link", {name:"이용약관", exact:true});
  await expect(privacy).toHaveAttribute("href", "/settings/privacy");
  await expect(terms).toHaveAttribute("href", "/settings/terms");
  await expect(privacy).toHaveCSS("font-weight", "700");
  expect(Number(await terms.evaluate(el => getComputedStyle(el).fontWeight))).toBeLessThan(700);
  expect(await privacy.evaluate(el => getComputedStyle(el).color)).not.toBe(await terms.evaluate(el => getComputedStyle(el).color));
  await expect(footer.locator('a[href^="mailto:"]')).toHaveCount(1);
  // 사업자 정보는 등록한 뒤에만 첫 화면에 나온다(등록 전 안내는 요금제 화면에만)
  await expect(footer.getByText("사업자 정보는")).toHaveCount(0);
});

test("요금제 화면도 같은 푸터를 쓰고, 사업자 정보 등록 전 안내는 여기에만 보인다", async ({page}) => {
  await page.goto("/pricing");
  const footer = page.locator("footer.landing-footer");
  await expect(footer.getByRole("navigation", {name:"푸터 메뉴"}).getByRole("link")).toHaveText(["사용 가이드", "요금제", "고객센터"]);
  await expect(footer.getByRole("link", {name:"개인정보처리방침", exact:true})).toHaveAttribute("href", "/settings/privacy");
  await expect(footer.getByText("사업자 정보는 사업자등록과 통신판매업 신고를 마친 뒤 이곳에 표시해요")).toBeVisible();
  await expect(page.locator("main address, .pricing-business")).toHaveCount(0);
});

test("휴대폰 390: 푸터는 위아래로 쌓이고 링크는 누르기 쉬운 높이다", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/");
  const footer = page.locator("footer.landing-footer");
  await footer.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const link of await footer.getByRole("link").all()) {
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  const brand = await footer.locator(".footer-brand").boundingBox();
  const menu = await footer.getByRole("navigation", {name:"푸터 메뉴"}).boundingBox();
  const legal = await footer.locator(".footer-legal").boundingBox();
  expect(menu.y).toBeGreaterThan(brand.y);
  // 로고 묶음은 가운데가 아니라 아래 줄과 같은 왼쪽 선에 붙는다
  expect(Math.abs(brand.x - legal.x)).toBeLessThan(2);
});

// 랜딩 showcase: 실제 앱 영상 4개(고정 무대), 체험 세 개, 동작 줄이기와 자동 재생 규칙을 검사한다.
async function offline(page) {
  await page.route("**/_allauth/**", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify({status:401, data:{}, meta:{is_authenticated:false}}),
  }));
  await page.route("**/api/v1/**", route => route.fulfill({status:503, contentType:"application/json", body:JSON.stringify({detail:"offline"})}));
}

// 고정 무대의 단계: 설명(section#id) 다음에 그 영상(.showcase-scene[data-for=id])이 온다.
const STEPS = ["resume", "autofill", "japan", "overview"];
const scene = (page, id) => page.locator(`.showcase-scene[data-for="${id}"]`);
// 그 단계 설명의 가운데를 화면 세로 가운데로 옮긴다(위쪽 끝이 가운데를 지났으니 그 단계이고,
// 첫 단계는 무대가 다 들어와 고정된 뒤, 마지막 단계는 무대가 떠나기 전이다)
async function showStep(page, id) {
  await page.locator(`#${id}`).evaluate(el => {
    const box = el.getBoundingClientRect();
    window.scrollTo({top:box.top + window.scrollY + box.height / 2 - window.innerHeight * 0.5, behavior:"instant"});
  });
}

test("섹션 제목과 기능 바로가기가 설계 순서대로 있다", async ({page}) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("main h2")).toHaveText([
    "지원서마다 다시 쓰던 칸을 한 곳에 모아요",
    "지원서의 빈칸은 이력서로 채워요",
    "일본 공고에는 일본어판으로",
    "마감 전에 덜 쓴 곳을 찾아요",
    "공고마다 맞는 경험을 골라 비교해요",
    "같은 글인데, 왜 글자수가 다를까요?",
    "이력서 한 장으로 시작해요",
  ], {useInnerText:true});
  const shelf = page.getByRole("navigation", {name:"기능 바로가기"});
  await expect(shelf.getByRole("link")).toHaveText([/^이력서/, /^지원서 자동 작성/, /^해외 지원/, /^지원 현황/, /^경험 보관함/, /^글자수 규칙/]);
  for (const [name, hash] of [["이력서","#resume"],["지원서 자동 작성","#autofill"],["해외 지원","#japan"],["지원 현황","#overview"],["경험 보관함","#vault"],["글자수 규칙","#rules"]]) {
    await expect(shelf.getByRole("link", {name:new RegExp("^" + name)})).toHaveAttribute("href", hash);
  }
  await shelf.getByRole("link", {name:new RegExp("^지원 현황")}).click();
  await expect(page).toHaveURL(/#overview$/);
  // 바로가기로 들어온 단계의 화면이 무대에 보인다
  await expect(scene(page, "overview")).toHaveAttribute("data-active", "true");
});

// 넓은 화면: 왼쪽 설명만 스크롤되고 오른쪽 예시 화면은 position: sticky로 제자리에 남아 단계마다 바뀐다.
test("고정 무대: 스크롤해도 예시 화면은 제자리에 있고, 지나는 설명에 맞춰 바뀌며 그 영상만 재생한다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});   // 바뀌는 효과 없이 바로 확인(자동 재생은 그대로)
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const tops = [];
  for (const [index, id] of STEPS.entries()) {
    await showStep(page, id);
    await expect(page.locator(`#${id}`)).toHaveAttribute("data-active", "true");
    for (const other of STEPS) {
      await expect(scene(page, other)).toHaveCSS("opacity", other === id ? "1" : "0");
      await expect.poll(() => scene(page, other).locator("video").evaluate(el => !el.paused)).toBe(other === id);
    }
    await expect(scene(page, id)).toHaveCSS("position", "sticky");
    await expect(page.locator(".showcase-toolbar .showcase-progress")).toContainText(`${index + 1} / 4`);
    await expect(scene(page, id)).toBeInViewport({ratio:0.99});
    tops.push((await scene(page, id).boundingBox()).y);
  }
  // 네 단계 모두 같은 자리(화면 세로 가운데, 머리 아래)에 고정돼 있다
  for (const top of tops.slice(1)) expect(Math.abs(top - tops[0])).toBeLessThan(1.5);
  expect(tops[0]).toBeGreaterThanOrEqual(72);
  // 무대를 지나 아래 체험으로 가면 무대도 함께 올라가고 영상은 멈춘다
  await page.locator("#vault").scrollIntoViewIfNeeded();
  await expect.poll(() => scene(page, "overview").locator("video").evaluate(el => el.paused)).toBe(true);
});

test("고정 무대 키보드: 설명의 링크 다음 Tab은 그 단계 영상 버튼이고, 다음 설명으로 가면 무대도 바뀐다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  await page.locator("#resume").getByRole("link", {name:"내 이력서 열기"}).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", {name:/^이력서 작성 영상 (일시정지|재생)$/})).toBeFocused();
  await expect(scene(page, "resume")).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(page.locator("#autofill").getByRole("link", {name:"예시 양식으로 해 보기"})).toBeFocused();
  await expect(scene(page, "autofill")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#autofill")).toHaveCSS("opacity", "1");
  await expect(page.locator("#resume")).not.toHaveCSS("opacity", "1");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const button = page.getByRole("button", {name:/^자동 작성 영상 (일시정지|재생)$/});
  await expect(button).toBeFocused();
  await expect(scene(page, "autofill")).toHaveCSS("opacity", "1");
  await expect(button).toBeInViewport();
});

// 예시 화면은 기본이 웹 화면(PC 브라우저)이고, 도구 줄에서 폰 화면(홈 화면에 추가한 PWA)으로 바꿀 수 있다.
test("예시 화면 고르기: 폰 화면(PWA)을 고르면 네 단계 모두 휴대폰 화면으로 바뀌고, 무대는 그대로 고정된다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const group = page.getByRole("group", {name:"예시 화면"});
  const web = group.getByRole("button", {name:"웹 화면", exact:true});
  const phone = group.getByRole("button", {name:/^폰 화면/});
  await expect(web).toHaveAttribute("aria-pressed", "true");
  await expect(phone).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".showcase-scene .feature-video-phone")).toHaveCount(0);
  await showStep(page, "resume");
  await expect(scene(page, "resume").locator(".feature-video-tab")).toBeVisible();
  await phone.click();
  await expect(phone).toHaveAttribute("aria-pressed", "true");
  await expect(web).toHaveAttribute("aria-pressed", "false");
  const tops = [];
  for (const id of STEPS) {
    await showStep(page, id);
    const media = scene(page, id);
    await expect(media).toHaveAttribute("data-device", "phone");
    await expect(media.locator("video source")).toHaveAttribute("src", `/media/${{resume:"resume-write", autofill:"form-autofill", japan:"japan-es", overview:"overview-check"}[id]}-phone.mp4`);
    await expect(media.locator(".feature-video-phone")).toBeVisible();
    await expect(media.locator(".feature-video-tab")).toHaveCount(0);
    await expect(media).toBeInViewport({ratio:0.99});
    await expect.poll(() => media.locator("video").evaluate(el => !el.paused)).toBe(true);
    tops.push((await media.locator(".feature-video-phone").boundingBox()).y);
  }
  for (const top of tops.slice(1)) expect(Math.abs(top - tops[0])).toBeLessThan(1.5);
  // 세로 화면이라도 화면 높이 안에 들어간다
  const box = await scene(page, "overview").boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await web.click();
  await expect(scene(page, "overview").locator("video source")).toHaveAttribute("src", "/media/overview-check.mp4");
  await expect(scene(page, "overview").locator(".feature-video-tab")).toBeVisible();
});

test("도구 줄(웹·폰 고르기, 단계 표시)은 무대 바로 위에 붙어 있다가 무대와 함께 떠난다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const toolbar = page.locator(".showcase-toolbar");
  const top = id => page.locator(`#${id}`).evaluate(el => el.getBoundingClientRect().top + window.scrollY);
  const vault = await top("vault");
  // [스크롤 위치, 그때의 단계]: 무대가 들어오는 동안 → 단계마다 → 무대가 풀려 올라가는 동안
  const checks = [[await top("resume") - 800 * 0.55, 0]];
  for (const [index, id] of STEPS.entries()) checks.push([await top(id) - 800 * 0.3, index]);
  checks.push([vault - 600, 3], [vault - 300, 3]);
  for (const [y, index] of checks) {
    await page.evaluate(v => window.scrollTo({top:v, behavior:"instant"}), y);
    const media = scene(page, STEPS[index]);
    await expect(media).toHaveAttribute("data-active", "true");
    await expect(toolbar.locator(".showcase-progress")).toContainText(`${index + 1} / 4`);
    const bar = await toolbar.boundingBox();
    const box = await media.boundingBox();
    expect(Math.abs(bar.y + bar.height - box.y)).toBeLessThan(1.5);
  }
});

test("좁은 창(터치 아님): 처음에는 웹 화면이고, 맨 위에서 폰 화면을 고르면 쌓인 영상이 모두 휴대폰 화면이 되며 가로로 넘치지 않는다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:390, height:844});
  await page.goto("/");
  const group = page.getByRole("group", {name:"예시 화면"});
  expect((await group.boundingBox()).y).toBeLessThan((await page.locator("#resume").boundingBox()).y);
  await expect(page.locator(".showcase-progress")).toBeHidden();
  // 터치가 아닌 좁은 창(PC 창을 줄인 경우)은 휴대폰 방문자가 아니다
  await expect(group.getByRole("button", {name:"웹 화면", exact:true})).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", {name:/^폰 화면/}).click();
  for (const id of STEPS) {
    const frame = scene(page, id).locator(".feature-video-phone");
    await expect(frame).toBeVisible();
    const box = await frame.boundingBox();
    expect(box.width).toBeLessThanOrEqual(240.5);
    expect(Math.abs(box.x + box.width / 2 - 195)).toBeLessThan(2);   // 가운데
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await scene(page, "overview").locator("video").scrollIntoViewIfNeeded();
  await expect.poll(() => scene(page, "overview").locator("video").evaluate(el => !el.paused)).toBe(true);
});

// 휴대폰 방문자(주 입력이 터치 + 기기 화면 짧은 쪽 600px 미만, lib/phone-visitor.ts)는 처음부터 폰 화면을 본다.
test.describe("휴대폰 방문자(터치, 390×844)", () => {
  test.use({viewport:{width:390, height:844}, isMobile:true, hasTouch:true});

  test("처음부터 폰 화면을 보여 주고 웹 화면 영상은 받지 않으며, 웹 화면을 고르면 그 선택이 우선한다", async ({page}) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"reduce"});
    const media = [];
    page.on("request", request => { if (request.url().includes("/media/")) media.push(request.url()); });
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const group = page.getByRole("group", {name:"예시 화면"});
    const phone = group.getByRole("button", {name:/^폰 화면/});
    await expect(phone).toHaveAttribute("aria-pressed", "true");
    for (const id of STEPS) {
      await expect(scene(page, id)).toHaveAttribute("data-device", "phone");
      await expect(scene(page, id).locator(".feature-video-phone")).toBeVisible();
    }
    for (const id of ["resume", "overview"]) {
      const video = scene(page, id).locator("video");
      await video.scrollIntoViewIfNeeded();
      await expect.poll(() => video.evaluate(el => !el.paused)).toBe(true);
      await expect(video.locator("source")).toHaveAttribute("src", /-phone\.mp4$/);
    }
    expect(media.some(url => /\/media\/(resume-write|form-autofill|japan-es|overview-check)\.(mp4|webp)$/.test(url))).toBe(false);
    await group.getByRole("button", {name:"웹 화면", exact:true}).click();
    await expect(phone).toHaveAttribute("aria-pressed", "false");
    await expect(scene(page, "overview")).toHaveAttribute("data-device", "web");
    await expect(scene(page, "overview").locator(".feature-video-tab")).toBeVisible();
  });
});

test.describe("태블릿 방문자(터치, 820×1180)", () => {
  test.use({viewport:{width:820, height:1180}, isMobile:true, hasTouch:true});

  test("터치라도 화면이 크면 처음에는 웹 화면이다", async ({page}) => {
    await offline(page);
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const group = page.getByRole("group", {name:"예시 화면"});
    await expect(group.getByRole("button", {name:"웹 화면", exact:true})).toHaveAttribute("aria-pressed", "true");
    await expect(scene(page, "resume")).toHaveAttribute("data-device", "web");
  });
});

test("좁은 화면: 무대를 고정하지 않고 설명 → 영상 순서로 쌓으며, 보이는 영상만 재생한다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:390, height:844});
  await page.goto("/");
  let previous = 0;
  for (const id of STEPS) {
    const copy = (await page.locator(`#${id}`).boundingBox()).y;
    const media = scene(page, id);
    await expect(media).not.toHaveCSS("position", "sticky");
    await expect(media).toHaveCSS("opacity", "1");
    await expect(media.locator(".showcase-progress")).toBeHidden();
    const y = (await media.boundingBox()).y;
    expect(copy).toBeGreaterThan(previous);
    expect(y).toBeGreaterThan(copy);
    previous = y;
  }
  await scene(page, "japan").scrollIntoViewIfNeeded();
  await expect.poll(() => scene(page, "japan").locator("video").evaluate(el => !el.paused)).toBe(true);
  expect(await scene(page, "resume").locator("video").evaluate(el => el.paused)).toBe(true);
});

test("넓지만 낮은 화면: 무대를 고정하지 않고 단계마다 설명과 영상을 나란히 둔다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280, height:520});
  await page.goto("/");
  for (const id of STEPS) {
    const copy = await page.locator(`#${id}`).boundingBox();
    const media = scene(page, id);
    await expect(media).not.toHaveCSS("position", "sticky");
    await expect(media).toHaveCSS("opacity", "1");
    const box = await media.boundingBox();
    expect(box.x).toBeGreaterThan(copy.x + copy.width - 1);
    expect(box.width).toBeLessThan(1280 * 0.6);
  }
});

// 보호 방식: 남색 띠 대신 시작하기 버튼 아래 한 줄. 자세한 내용은 푸터의 개인정보처리방침.
test("보호 방식은 시작하기 아래 한 줄이고, 바탕을 칠하지 않아 시스템 설정의 배경색을 따른다", async ({page}) => {
  await offline(page);
  await page.addInitScript(() => localStorage.setItem("intro.display.coolBackground", "1"));
  await page.goto("/");
  await expect(page.locator(".privacy-band, #privacy")).toHaveCount(0);
  const start = page.locator("#start");
  const trust = start.getByRole("list", {name:"내 이력은 나만 열 수 있게"});
  await expect(trust.getByRole("listitem")).toHaveText([
    "로그인하면 회원별 키로 암호화",
    "채용 사이트 비밀번호는 받지 않아요",
    "AI에는 이름·연락처를 가려서 보내요",
    "첨부 파일은 이 브라우저에만",
  ]);
  await expect(trust).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(start).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".landing")).toHaveCSS("background-color", "rgb(237, 241, 247)");
  const button = start.getByRole("link", {name:"내 이력서 작성하기"});
  expect((await trust.boundingBox()).y).toBeGreaterThan((await button.boundingBox()).y);
});

test("시스템 동작 줄이기가 켜져 있어도 영상은 자동 재생하고, 포스터·설명·일시정지 버튼을 갖춘다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(page.locator("main video")).toHaveCount(5);
  await expect(page.locator("#how video")).toHaveAttribute("poster", "/media/resume-workflow.webp");
  await expect(page.locator("#how video")).toHaveAttribute("preload", "metadata");
  for (const id of STEPS) {
    const video = scene(page, id).locator("video");
    await showStep(page, id);
    await expect(video).toHaveAttribute("poster", /\/media\/[a-z-]+\.webp$/);
    await expect(video).toHaveAttribute("aria-describedby", /.+/);
    await expect.poll(() => video.evaluate(el => !el.paused)).toBe(true);
  }
  await showStep(page, "autofill");
  const autofill = scene(page, "autofill");
  const pause = autofill.getByRole("button", {name:"자동 작성 영상 일시정지"});
  await expect(pause).toBeVisible();
  await pause.focus();
  await page.keyboard.press("Enter");
  await expect(autofill.getByRole("button", {name:"자동 작성 영상 재생"})).toBeVisible();
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(300);
  expect(await autofill.locator("video").evaluate(el => el.paused)).toBe(true);
});

test("자동 재생: 지금 단계 영상만 재생하고, 지나치지 않은 단계의 영상 파일은 받지 않는다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:1280, height:800});
  const media = [];
  page.on("request", request => { if (request.url().includes("/media/")) media.push(request.url()); });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(media.some(url => /japan-es\./.test(url))).toBe(false);
  expect(media.some(url => /overview-check\./.test(url))).toBe(false);
  await showStep(page, "overview");
  const overview = scene(page, "overview").locator("video");
  await expect.poll(() => overview.evaluate(el => !el.paused)).toBe(true);
  await expect.poll(() => media.some(url => /overview-check\.webp$/.test(url))).toBe(true);
  expect(await scene(page, "resume").locator("video").evaluate(el => el.paused)).toBe(true);
  // 한 번도 지금 단계가 되지 않은 영상은 재생하지 않았으니 영상 파일도 받지 않는다
  expect(media.some(url => /(form-autofill|japan-es)\.mp4/.test(url))).toBe(false);
});

test("앱 설정의 동작 줄이기를 켜면 자동 재생하지 않고, 무대도 움직이지 않고 바로 바뀐다", async ({page}) => {
  await offline(page);
  await page.addInitScript(() => localStorage.setItem("intro.display.reduceMotion", "1"));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  await expect(page.locator(".showcase")).toHaveAttribute("data-still", "true");
  await showStep(page, "overview");
  await expect(scene(page, "overview")).toHaveAttribute("data-active", "true");
  await expect(scene(page, "overview")).toHaveCSS("transition-duration", "0s");
  await expect(scene(page, "overview")).toHaveCSS("transform", "none");
  await page.waitForTimeout(500);
  expect(await scene(page, "overview").locator("video").evaluate(el => el.paused)).toBe(true);
});

test("MatchDemo: 키보드로 항목과 공고를 바꾸면 결과가 바뀐다", async ({page}) => {
  await offline(page);
  await page.goto("/#vault");
  const result = page.locator(".match-result");
  await expect(result).toContainText("필수 기술 2/2 · 우대 기술 0/3 · 인재상 0/3");
  const hackathon = page.getByRole("checkbox", {name:/교내 해커톤 우수상/});
  await hackathon.focus();
  await page.keyboard.press("Space");
  await expect(hackathon).toBeChecked();
  await expect(result).toContainText("필수 기술 2/2 · 우대 기술 1/3 · 인재상 2/3");
  await page.getByRole("radio", {name:/한빛테크/}).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", {name:/누리소프트/})).toBeChecked();
  await expect(result).toContainText("필수 기술 0/2 · 우대 기술 0/2 · 인재상 1/2");
  await expect(result).toContainText("공고에 없는 내 기술: React, TypeScript");
});

test("KanaDemo: 이름을 바꾸면 읽기가 바뀌고, 한글이 아니면 안내한다", async ({page}) => {
  await offline(page);
  await page.goto("/#japan");
  const input = page.getByLabel("한글 이름");
  await expect(input).toHaveValue("김지원");
  const status = page.locator("#japan [role=status]");
  await expect(status).toContainText("キム ジウォン");
  await expect(status).toContainText("きむ じうぉん");
  await input.click({clickCount:3});
  await page.keyboard.type("박서연");
  await expect(status).toContainText("パク ソヨン");
  await input.click({clickCount:3});
  await page.keyboard.type("Kim");
  await expect(status).toContainText("한글로 쓴 이름을 넣어 보세요");
});

test("언어 버튼: 영어로 바꾸면 안내·이름 표기·링크가 영문판으로 바뀐다", async ({page}) => {
  await offline(page);
  await page.goto("/#japan");
  const group = page.getByRole("group", {name:"공고 언어"});
  const japanese = group.getByRole("button", {name:"日本語"});
  const english = group.getByRole("button", {name:/English/});
  await expect(japanese).toHaveAttribute("aria-pressed", "true");
  await expect(english).toHaveAttribute("aria-pressed", "false");
  await english.click();
  await expect(english).toHaveAttribute("aria-pressed", "true");
  await expect(japanese).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#japan-title")).toHaveText("영어 공고에는영문판으로");
  await expect(page.locator("#japan").getByRole("link", {name:"영문판 열기"})).toHaveAttribute("href", "/dashboard?view=en");
  const status = page.locator("#japan [role=status]");
  await expect(status).toContainText("First name");
  await expect(status).toContainText("Jiwon");
  await expect(status).toContainText("Kim");
  const input = page.getByLabel("한글 이름");
  await input.click({clickCount:3});
  await page.keyboard.type("박서연");
  await expect(status).toContainText("Seoyeon");
  await expect(status).toContainText("Park");
  await japanese.click();
  await expect(page.locator("#japan-title")).toHaveText("일본 공고에는일본어판으로");
  await expect(page.locator("#japan").getByRole("link", {name:"일본어판 열기"})).toHaveAttribute("href", "/dashboard?view=ja");
  await expect(input).toHaveValue("박서연");
  await expect(status).toContainText("パク ソヨン");
});

test("영상이 나타날 때 레이아웃이 흔들리지 않는다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => { window.__shift = 0; new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value; }).observe({type:"layout-shift", buffered:true}); });
  for (const id of [...STEPS, "vault", "rules"]) {
    await page.locator("#" + id).scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => window.__shift)).toBeLessThan(0.02);
});

test.describe("화면 확인", () => {
  test("1280 화면: 단계마다 무대에 포스터가 붙는다(단계별 화면 캡처)", async ({page}, testInfo) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.setViewportSize({width:1280, height:800});
    await page.goto("/");
    for (const [index, id] of STEPS.entries()) {
      await showStep(page, id);
      await expect(scene(page, id)).toHaveAttribute("data-active", "true");
      await expect(scene(page, id).locator("video")).toHaveAttribute("poster", /\.webp$/);
      await page.screenshot({path:testInfo.outputPath(`landing-1280-step${index + 1}.png`)});
    }
    await page.screenshot({fullPage:true, path:testInfo.outputPath("landing-1280.png")});
  });

  test("휴대폰 390: 가로로 넘치지 않는다", async ({page}, testInfo) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.setViewportSize({width:390, height:844});
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({fullPage:true, path:testInfo.outputPath("landing-390.png")});
  });
});

// 첫 화면(화면 높이만큼): 바탕에서 채용 사이트 타일이 제목 둘레를 회전목마처럼 돈다(three.js).
// 제목의 '지원' 자리에 사이트 이름이 바뀌어 들어가고, 사이트를 고르면 멈춘다. WebGL이 없으면 2D 띠로 바뀐다.
test.describe("첫 화면", () => {
  const word = page => page.locator('.hero-swap em[data-state="on"]');
  const sitesGroup = page => page.getByRole("group", {name:"이 채용 사이트의 지원 양식에 맞춰 채워요"});
  const noWebGL = () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/.test(String(type)) ? null : original.call(this, type, ...rest);
    };
  };

  test("3D 장면이 첫 화면을 꽉 채우고, 화면 읽기에서는 숨긴다", async ({page}) => {
    await offline(page);
    await page.setViewportSize({width:1280, height:800});
    await page.goto("/");
    const hero = page.locator(".landing-hero");
    await expect(hero).toHaveAttribute("data-mode", "orbit");
    const orbit = page.locator(".hero-orbit");
    await expect(orbit).toHaveAttribute("data-ready", "true", {timeout:15000});
    await expect(orbit).toHaveAttribute("aria-hidden", "true");
    const [heroBox, canvasBox, headerBox] = await Promise.all([hero.boundingBox(), orbit.locator("canvas").boundingBox(), page.locator("header.landing-nav").boundingBox()]);
    expect(heroBox.height).toBeGreaterThanOrEqual(800 - headerBox.height - 1);
    expect(Math.abs(canvasBox.width - heroBox.width)).toBeLessThan(2);
    expect(Math.abs(canvasBox.height - heroBox.height)).toBeLessThan(2);
    // 작성 영상은 첫 화면 바로 아래
    expect((await page.locator("#how").boundingBox()).y).toBeGreaterThanOrEqual(heroBox.y + heroBox.height - 1);
  });

  test("제목은 한 문장으로 읽히고, '지원' 자리에 채용 사이트 이름이 차례로 들어간다", async ({page}) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/");
    await expect(page.getByRole("heading", {level:1})).toHaveAccessibleName("한 번 쓴 내 이력, 지원 양식에 맞게.");
    await expect(word(page)).toHaveText("지원");
    await expect(word(page)).toHaveText("원티드", {timeout:6000});
  });

  test("키보드로 사이트 버튼에 들어오면 목록이 보이고, 고르면 제목이 그 사이트로 멈춘다", async ({page}) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/");
    const group = sitesGroup(page);
    await expect(group.getByRole("button")).toHaveCount(13);
    await expect(group).not.toBeInViewport();
    await page.getByRole("link", {name:"사용 방법 보기"}).first().focus();
    await page.keyboard.press("Tab");
    const jobkorea = group.getByRole("button", {name:"잡코리아", exact:true});
    await jobkorea.focus();
    await expect(group).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(jobkorea).toHaveAttribute("aria-pressed", "true");
    await expect(word(page)).toHaveText("잡코리아");
    await page.waitForTimeout(3200);
    await expect(word(page)).toHaveText("잡코리아");
    await page.keyboard.press("Enter");
    await expect(jobkorea).toHaveAttribute("aria-pressed", "false");
    await expect(word(page)).not.toHaveText("잡코리아", {timeout:6000});
  });

  test("움직임 멈추기 버튼은 회전목마와 제목을 멈춘다", async ({page}) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/");
    await page.getByRole("button", {name:"움직임 멈추기"}).click();
    await expect(page.getByRole("button", {name:"움직임 다시 켜기"})).toBeVisible();
    await expect(page.locator(".hero-orbit")).toHaveAttribute("data-paused", "true");
    const before = await word(page).textContent();
    await page.waitForTimeout(3200);
    await expect(word(page)).toHaveText(before);
  });

  test("동작 줄이기면 저절로 돌거나 바뀌지 않고 멈춤 버튼도 없다(고르기는 된다)", async ({page}) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.goto("/");
    await expect(page.locator(".hero-orbit")).toHaveAttribute("data-still", "true");
    await expect(page.getByRole("button", {name:"움직임 멈추기"})).toHaveCount(0);
    await page.waitForTimeout(3000);
    await expect(word(page)).toHaveText("지원");
    await sitesGroup(page).getByRole("button", {name:"LinkedIn"}).dispatchEvent("click");
    await expect(word(page)).toHaveText("LinkedIn");
  });

  test("WebGL을 쓸 수 없으면 흐르는 2D 사이트 띠로 바뀐다(동작 줄이기면 모두 펼침)", async ({page}) => {
    await offline(page);
    await page.addInitScript(noWebGL);
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.goto("/");
    await expect(page.locator(".landing-hero")).toHaveAttribute("data-mode", "strip", {timeout:15000});
    await expect(page.locator(".hero-orbit")).toHaveCount(0);
    const chips = sitesGroup(page).getByRole("button");
    await expect(chips).toHaveCount(13);
    for (const chip of await chips.all()) await expect(chip).toBeInViewport();
  });

  test("색은 시스템 설정의 배경색을 따른다(쿨 그레이)", async ({page}) => {
    await offline(page);
    await page.addInitScript(() => localStorage.setItem("intro.display.coolBackground", "1"));
    await page.goto("/");
    await expect(page.locator(".landing")).toHaveCSS("background-color", "rgb(237, 241, 247)");
  });
});
