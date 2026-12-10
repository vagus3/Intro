import { expect, test } from "@playwright/test";

// 랜딩 머리: 기능별 탭 없이 '서비스 이용하러 가기' 하나로 플랫폼(내 이력서)에 들어간다.
// 그 옆에는 로그인 전 "로그인 · 회원가입", 로그인 뒤 "계정".
const user = {id:"u-1", email:"jiwon@example.com", display:"jiwon", has_usable_password:false};

async function mockSession(page, session) {
  await page.route("**/_allauth/browser/v1/auth/session", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify(session),
  }));
}

test("로그인 전: 머리에는 로그인 · 회원가입과 서비스 이용하러 가기만 있고 기능 탭은 없다", async ({page}) => {
  await mockSession(page, {status:401, data:{}, meta:{is_authenticated:false}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveAttribute("href", "/auth/login");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard");
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveCount(0);
  await expect(header.getByRole("navigation")).toHaveCount(0);
  for (const name of ["채용 사이트", "지원 현황", "경험 보관함", "공고 가져오기", "요금제"]) {
    await expect(header.getByRole("link", {name, exact:true})).toHaveCount(0);
  }
});

test("로그인 서버에 연결할 수 없을 때도 로그인 · 회원가입과 서비스 이용하러 가기를 보여 준다", async ({page}) => {
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveAttribute("href", "/auth/login");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard");
});

test("로그인 뒤: 머리에는 계정과 서비스 이용하러 가기가 있다", async ({page}) => {
  await mockSession(page, {status:200, data:{user}, meta:{is_authenticated:true}});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toHaveAttribute("href", "/dashboard");
  await expect(header.getByRole("link", {name:"계정", exact:true})).toHaveAttribute("href", "/settings/account");
  await expect(header.getByRole("link", {name:"로그인 · 회원가입", exact:true})).toHaveCount(0);
});

test("머리는 스크롤해도 위에 붙어 있고, 휴대폰에서는 '로그인'으로 줄여 한 줄에 들어간다", async ({page}) => {
  await mockSession(page, {status:401, data:{}, meta:{is_authenticated:false}});
  await page.setViewportSize({width:360, height:740});
  await page.goto("/");
  const header = page.locator("header.landing-nav");
  const login = header.getByRole("link", {name:"로그인 · 회원가입", exact:true});
  await expect(login).toHaveText("로그인", {useInnerText:true});
  await expect(header.getByRole("link", {name:"서비스 이용하러 가기"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.mouse.wheel(0, 900);
  await expect(header).toHaveAttribute("data-scrolled");
  expect((await header.boundingBox()).y).toBe(0);
});

test("랜딩 푸터: 고객센터 링크는 /help로 가고 옛 FAQ 앵커 링크는 없다", async ({page}) => {
  await page.goto("/");
  const footer = page.locator("footer.landing-footer");
  await expect(footer.getByRole("link", {name:"고객센터", exact:true})).toHaveAttribute("href", "/help");
  await expect(footer.locator('a[href="/guide#faq"]')).toHaveCount(0);
});

// 랜딩 showcase: 실제 앱 영상 4개, 체험 세 개, 동작 줄이기와 자동 재생 규칙을 검사한다.
async function offline(page) {
  await page.route("**/_allauth/**", route => route.fulfill({
    status:200, contentType:"application/json", body:JSON.stringify({status:401, data:{}, meta:{is_authenticated:false}}),
  }));
  await page.route("**/api/v1/**", route => route.fulfill({status:503, contentType:"application/json", body:JSON.stringify({detail:"offline"})}));
}

test("섹션 제목과 기능 바로가기가 설계 순서대로 있다", async ({page}) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("main h2")).toHaveText([
    "지원서마다 다시 쓰던 칸을 한 곳에 모아요",
    "지원서의 빈칸은 이력서로 채워요",
    "일본 공고에는 일본어판으로",
    "공고마다 맞는 경험을 골라 비교해요",
    "마감 전에 덜 쓴 곳을 찾아요",
    "같은 글인데, 왜 글자수가 다를까요?",
    "내 이력은 나만 열 수 있게",
    "이력서 한 장으로 시작해요",
  ], {useInnerText:true});
  const shelf = page.getByRole("navigation", {name:"기능 바로가기"});
  await expect(shelf.getByRole("link")).toHaveCount(6);
  for (const [name, hash] of [["이력서","#resume"],["지원서 자동 작성","#autofill"],["해외 지원","#japan"],["경험 보관함","#vault"],["지원 현황","#overview"],["글자수 규칙","#rules"]]) {
    await expect(shelf.getByRole("link", {name:new RegExp("^" + name)})).toHaveAttribute("href", hash);
  }
  await shelf.getByRole("link", {name:new RegExp("^지원 현황")}).click();
  await expect(page).toHaveURL(/#overview$/);
});

test("시스템 동작 줄이기가 켜져 있어도 영상은 자동 재생하고, 포스터·설명·일시정지 버튼을 갖춘다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(page.locator("main video")).toHaveCount(5);
  await expect(page.locator("#how video")).toHaveAttribute("poster", "/media/resume-workflow.webp");
  await expect(page.locator("#how video")).toHaveAttribute("preload", "metadata");
  for (const id of ["resume", "autofill", "japan", "overview"]) {
    const video = page.locator(`#${id} video`);
    await video.scrollIntoViewIfNeeded();
    await expect(video).toHaveAttribute("poster", /\/media\/[a-z-]+\.webp$/);
    await expect(video).toHaveAttribute("aria-describedby", /.+/);
    await expect.poll(() => video.evaluate(el => !el.paused)).toBe(true);
  }
  const autofill = page.locator("#autofill");
  await autofill.scrollIntoViewIfNeeded();
  const pause = autofill.getByRole("button", {name:"자동 작성 영상 일시정지"});
  await expect(pause).toBeVisible();
  await pause.focus();
  await page.keyboard.press("Enter");
  await expect(autofill.getByRole("button", {name:"자동 작성 영상 재생"})).toBeVisible();
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(300);
  expect(await autofill.locator("video").evaluate(el => el.paused)).toBe(true);
});

test("자동 재생: 화면에 절반 이상 보일 때만 재생하고, 필요한 파일만 받는다", async ({page}) => {
  await offline(page);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:1280, height:800});
  const media = [];
  page.on("request", request => { if (request.url().includes("/media/")) media.push(request.url()); });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(media.some(url => /japan-es\./.test(url))).toBe(false);
  expect(media.some(url => /overview-check\./.test(url))).toBe(false);
  const overview = page.locator("#overview video");
  await overview.scrollIntoViewIfNeeded();
  await expect.poll(() => overview.evaluate(el => !el.paused)).toBe(true);
  await expect.poll(() => media.some(url => /overview-check\.webp$/.test(url))).toBe(true);
  expect(await page.locator("#resume video").evaluate(el => el.paused)).toBe(true);
});

test("앱 설정의 동작 줄이기를 켜면 자동 재생하지 않는다", async ({page}) => {
  await offline(page);
  await page.addInitScript(() => localStorage.setItem("intro.display.reduceMotion", "1"));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.goto("/");
  const overview = page.locator("#overview video");
  await overview.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  expect(await overview.evaluate(el => el.paused)).toBe(true);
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
  for (const id of ["resume", "autofill", "japan", "vault", "overview", "rules"]) {
    await page.locator("#" + id).scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => window.__shift)).toBeLessThan(0.02);
});

test.describe("화면 확인", () => {
  test("1280 화면 전체: 섹션마다 포스터가 붙는다", async ({page}, testInfo) => {
    await offline(page);
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.setViewportSize({width:1280, height:800});
    await page.goto("/");
    for (const id of ["resume", "autofill", "japan", "overview"]) {
      await page.locator(`#${id} video`).scrollIntoViewIfNeeded();
      await expect(page.locator(`#${id} video`)).toHaveAttribute("poster", /\.webp$/);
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
