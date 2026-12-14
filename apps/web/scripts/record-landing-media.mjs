// 랜딩 영상(실제 앱 화면, 가상 데이터)을 다시 만든다. 사용법은 README의 "랜딩 영상 다시 만들기"를 본다.
//   npm run build && npx next start -p 3210 -H 127.0.0.1   (별도 셸)
//   LANDING_BASE_URL=http://127.0.0.1:3210 CHROME_PATH=/usr/bin/google-chrome npm run media:landing [클립 이름]
//   LANDING_DEVICE=phone npm run media:landing [클립 이름]   → 휴대폰(PWA) 화면 `<클립>-phone.mp4·webp`
// 로그인은 흉내 내지 않고 "로그인 안 함"으로 응답한다. AI·API는 503으로 막는다. 데이터는 아래 가상 값만 쓴다.
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";

import { Reel, SIZES, encode, encodePoster } from "./lib/reel.mjs";
import { readRecord } from "../src/lib/experiences.ts";
import { fingerprint, parseVersion as parseJapanese, summarize, translationFields } from "../src/lib/translated.ts";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "public", "media");
const BASE = process.env.LANDING_BASE_URL || "http://127.0.0.1:3210";
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const MAX_KB = Number(process.env.LANDING_MEDIA_MAX_KB || 300);
const keepFrames = process.env.KEEP_FRAMES === "1";
const CROP_WIDTH = 720, CROP_HEIGHT = 480, CROP_Y = 160;
// 휴대폰(PWA): 390 너비 화면의 위쪽 780(1:2)을 그대로 찍는다. 앱 머리(56px)는 늘 위에 붙어 있으므로 그 아래를 기준으로 맞춘다.
const DEVICE = process.env.LANDING_DEVICE === "phone" ? "phone" : "web";
const PHONE = { viewport: { width: 390, height: 844 }, crop: { x: 0, y: 0, width: 390, height: 780 }, inset: 56 };

// ---- 가상 데이터(모두 가짜. 실제 개인정보가 아니다) ----
const RESUME = {
  name: "김지원", nameEnGiven: "Jiwon", nameEnFamily: "Kim", birthDate: "2002-03-14", phone: "010-1234-5678", email: "jiwon@example.com",
  postcode: "04001", region: "서울특별시", city: "마포구", addressDetail: "한빛로 12, 302호",
  school: "한빛대학교", major: "컴퓨터공학과",
  body: "사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다. 배차 대시보드의 첫 화면 표시 시간을 4.2초에서 1.6초로 줄였고, 해커톤에서는 키보드만으로 쓸 수 있는 무장애 지도를 만들었습니다.",
  motivation: "현장의 대기 시간을 줄이는 서비스 개발에 기여하고 싶습니다.",
  entries: [
    { id: "career-main", kind: "career", title: "가온물류", role: "프론트엔드 인턴", period: "2025.07 – 2025.12",
      action: "배차 대시보드에 가상 스크롤과 메모이제이션을 적용했습니다.", result: "첫 화면 표시 시간을 4.2초에서 1.6초로 줄였습니다.", links: [] },
    { id: "project-main", kind: "project", title: "무장애 지도 서비스", role: "팀장, 프론트엔드", period: "2025.05",
      action: "스크린 리더 사용자를 인터뷰하고 모든 기능을 키보드만으로 쓸 수 있게 설계했습니다.",
      result: "교내 해커톤 28개 팀 가운데 우수상을 받았습니다.", links: [{ id: "link-1", url: "https://example.com/barrier-free-map" }] },
  ],
};
const RESUME_BLANK_CAREER = JSON.parse(JSON.stringify(RESUME));
RESUME_BLANK_CAREER.entries[0].action = "";
RESUME_BLANK_CAREER.entries[0].result = "";

const ACTION = RESUME.entries[0].action;
const RESULT = RESUME.entries[0].result;

const RESUME_RAW = JSON.stringify(RESUME);
const sourceRecord = readRecord(RESUME_RAW);
const JA_BASE = {
  profile: {
    name: "キム ジウォン", kana: "キム ジウォン", school: "ハンビッ大学", major: "コンピュータ工学科",
    body: "ユーザーの待ち時間を減らすフロントエンドエンジニアです。配車ダッシュボードの初期表示を4.2秒から1.6秒に短縮し、ハッカソンではキーボードだけで使えるバリアフリー地図を作りました。",
    motivation: "現場の待ち時間を減らすサービスの開発に貢献したいと考えています。",
  },
  entries: {
    "career-main": { title: "ガオン物流", role: "フロントエンドインターン", period: "2025.07 – 2025.12",
      action: "配車ダッシュボードに仮想スクロールとメモ化を導入しました。", result: "初期表示時間を4.2秒から1.6秒に短縮しました。" },
    "project-main": { title: "バリアフリー地図サービス", role: "チームリーダー、フロントエンド", period: "2025.05",
      action: "スクリーンリーダー利用者にインタビューし、すべての機能をキーボードだけで使えるよう設計しました。",
      result: "学内ハッカソン28チーム中、優秀賞を受賞しました。" },
  },
};
// 일본어판의 원문 지문. 원본과 맞아야 "일본어 16개"로 나온다.
const sources = Object.fromEntries(translationFields(sourceRecord).map(field => [field.path, fingerprint(field.text)]));
const JA = { ...JA_BASE, sources: {} };
JA.sources = sources;
const JA_RAW = JSON.stringify(JA);
{
  const summary = summarize(sourceRecord, parseJapanese(JA_RAW));
  if (summary.pending.length !== 0 || summary.current !== 16) {
    throw new Error(`일본어판 시드가 원본과 맞지 않습니다(current=${summary.current}, pending=${summary.pending.length}).`);
  }
}

const CLIPS = {
  "resume-write": { path: "/dashboard", seed: { "intro.resume.source.v1": JSON.stringify(RESUME_BLANK_CAREER) }, record: recordResumeWrite },
  "form-autofill": { path: "/apply-assist", seed: { "intro.resume.source.v1": RESUME_RAW }, record: recordFormAutofill },
  "japan-es": { path: "/apply-assist", seed: { "intro.resume.source.v1": RESUME_RAW, "intro.resume.ja.v1": JA_RAW }, record: recordJapanEs },
  "overview-check": { path: "/overview", seed: { "intro.resume.source.v1": RESUME_RAW }, record: recordOverview },
};

async function preloadFonts(page, texts) {
  await page.evaluate(async list => {
    for (const text of list) {
      await document.fonts.load('400 16px "IBM Plex Sans KR"', text);
      await document.fonts.load('600 16px "IBM Plex Sans KR"', text);
      await document.fonts.load('400 16px "Hahmlet Variable"', text);
    }
  }, texts);
}

async function cropFor(page) {
  const box = await page.locator("main#main").boundingBox();
  if (!box) throw new Error("main#main 위치를 찾지 못했습니다.");
  return { x: Math.round(box.x + (box.width - CROP_WIDTH) / 2), y: CROP_Y, width: CROP_WIDTH, height: CROP_HEIGHT };
}

async function recordResumeWrite(page, reel) {
  await page.getByRole("heading", { name: "내 이력서", exact: true }).waitFor();
  await page.getByRole("status").filter({ hasText: "브라우저에 자동 저장" }).waitFor();
  await preloadFonts(page, [ACTION, RESULT]);
  await reel.alignTop(page.locator(".language-switch"), 24);
  await page.mouse.move(reel.pos.x, reel.pos.y);
  await reel.hold(1120);
  await reel.click(page.getByRole("navigation", { name: "이력서 작성 항목" }).getByRole("link", { name: "경력", exact: true }));
  await reel.alignTop(page.locator("#career"), 20);
  await reel.hold(480);
  const card = page.locator("#entry-career-main");
  await reel.click(card.getByLabel("담당 업무", { exact: true }));
  await reel.type(ACTION);
  await reel.hold(360);
  await reel.click(card.getByLabel("주요 성과", { exact: true }));
  await reel.type(RESULT);
  await reel.park();
  await reel.hold(2200);
  await reel.posterShot();
  return {
    check: async () => {
      // 입력한 뒤에는 textarea 값이 라벨 이름에 들어가므로 보이는 라벨 글자로 찾는다.
      const field = name => card.locator("label.resume-field").filter({ hasText: name }).locator("textarea");
      if (await field("담당 업무").inputValue() !== ACTION) throw new Error("담당 업무 값이 맞지 않습니다.");
      if (await field("주요 성과").inputValue() !== RESULT) throw new Error("주요 성과 값이 맞지 않습니다.");
    },
  };
}

async function recordFormAutofill(page, reel) {
  await page.getByRole("heading", { name: "채용 양식에 작성", exact: true }).waitFor();
  await page.getByText("저장한 이력서 사용 중").waitFor();
  const sheet = page.locator("section.sheet").filter({ has: page.getByRole("heading", { name: "대상 양식" }) });
  await reel.alignTop(sheet, 16);
  await page.mouse.move(reel.pos.x, reel.pos.y);
  await reel.hold(800);
  await reel.click(page.getByRole("button", { name: "경력형 예시", exact: true }));
  const iframe = page.locator('iframe[title="대상 지원서 예시"]');
  await iframe.contentFrame().getByText("경력 중심 지원서").waitFor();
  const autofill = page.getByRole("button", { name: "빈칸 자동 작성", exact: true });
  await autofill.click({ trial: true });
  await reel.hold(640);
  await reel.scrollIntoCrop(autofill, { align: "end", margin: 28 });
  await reel.click(autofill);
  const dialog = page.getByRole("dialog", { name: "지원서 자동 작성에 동의할까요?" });
  await dialog.waitFor();
  await reel.hold(1440);
  await reel.click(dialog.getByRole("button", { name: "동의하고 자동 작성", exact: true }), { steps: 10 });
  await page.getByRole("status").filter({ hasText: "개 입력" }).waitFor();
  await reel.scrollIntoCrop(iframe, { align: "start", margin: 12 });
  await reel.hold(800);
  const frame = await (await iframe.elementHandle()).contentFrame();
  await reel.scrollFrame(frame, { steps: 10 });
  await reel.park();
  await reel.hold(2000);
  await reel.posterShot();
  return {
    check: async () => {
      const values = await frame.evaluate(() => ({
        candidate: document.querySelector("#candidate")?.value ?? document.querySelector("#candidate")?.textContent,
        duties: document.querySelector("#duties")?.value ?? document.querySelector("#duties")?.textContent,
        impact: document.querySelector("#impact")?.value ?? document.querySelector("#impact")?.textContent,
      }));
      if (values.candidate !== "김지원" || values.duties !== ACTION || values.impact !== RESULT) throw new Error("자동 작성 결과가 맞지 않습니다: " + JSON.stringify(values));
    },
  };
}

async function recordJapanEs(page, reel) {
  await page.getByRole("button", { name: "일본 ES 예시", exact: true }).click();
  const iframe = page.locator('iframe[title="대상 지원서 예시"]');
  const frame = await (await iframe.elementHandle()).contentFrame();
  await frame.getByLabel("姓").waitFor();
  await page.locator(".japanese-strip").filter({ hasText: "일본어 16개" }).waitFor();
  await reel.alignTop(page.locator(".japanese-strip"), 16);
  await page.mouse.move(reel.pos.x, reel.pos.y);
  await reel.hold(1040);
  const autofill = page.getByRole("button", { name: "빈칸 자동 작성", exact: true });
  await reel.scrollIntoCrop(autofill, { align: "end", margin: 28 });
  await reel.hold(880);
  await reel.click(autofill);
  const dialog = page.getByRole("dialog", { name: "지원서 자동 작성에 동의할까요?" });
  await dialog.waitFor();
  await reel.hold(1200);
  await reel.click(dialog.getByRole("button", { name: "동의하고 자동 작성", exact: true }), { steps: 10 });
  await expect(frame.getByLabel("姓", { exact: true })).toHaveValue("キム");
  await reel.scrollIntoCrop(iframe, { align: "start", margin: 12 });
  await reel.hold(1040);
  await reel.scrollFrame(frame, { steps: 12 });
  await reel.park();
  await reel.hold(2200);
  await reel.posterShot();
  return {
    check: async () => {
      const values = {
        sei: await frame.getByLabel("姓", { exact: true }).inputValue(),
        mei: await frame.getByLabel("名", { exact: true }).inputValue(),
        univ: await frame.locator("input[name=university]").inputValue(),
      };
      if (values.sei !== "キム" || values.mei !== "ジウォン" || values.univ !== "ハンビッ大学") throw new Error("일본 ES 자동 작성 결과가 맞지 않습니다: " + JSON.stringify(values));
    },
  };
}

async function recordOverview(page, reel) {
  const region = page.getByRole("region", { name: "진행 중인 지원서" });
  await region.waitFor();
  await reel.alignTop(page.locator("main header").first(), 24);
  await page.mouse.move(reel.pos.x, reel.pos.y);
  const hanbit = region.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "한빛테크" }) });
  await reel.hold(1120);
  await reel.scrollIntoCrop(hanbit, { align: "start", margin: 16 });
  await reel.hold(480);
  const summary = hanbit.locator("summary");
  await reel.click(summary);
  await hanbit.locator("details[open]").waitFor();
  await reel.hold(400);
  await reel.scrollIntoCrop(summary, { align: "start", margin: 8 });
  await reel.park();
  await reel.hold(2640);
  await reel.posterShot();
  return {
    check: async () => {
      const text = await hanbit.locator("details[open]").innerText();
      if (!text.includes("아직 비어 있어요") || !text.includes("3자 초과")) throw new Error("지원 현황 내용이 맞지 않습니다.");
    },
  };
}

async function main() {
  const only = process.argv[2];
  if (only && !CLIPS[only]) throw new Error(`알 수 없는 클립: ${only} (${Object.keys(CLIPS).join(", ")})`);
  try {
    await fetch(BASE + "/");
  } catch {
    console.error("먼저 `npm run build && npx next start -p 3210 -H 127.0.0.1`을 실행하세요.");
    process.exit(1);
  }
  try {
    await run(FFMPEG, ["-version"]);
  } catch {
    console.error(`ffmpeg를 찾지 못했습니다(FFMPEG=${FFMPEG}).`);
    process.exit(1);
  }

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
  const report = [];
  try {
    for (const [name, clip] of Object.entries(CLIPS)) {
      if (only && only !== name) continue;
      const phone = DEVICE === "phone";
      const context = await browser.newContext({
        viewport: phone ? PHONE.viewport : { width: 1024, height: 800 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul",
        colorScheme: "light", reducedMotion: "no-preference", serviceWorkers: "block", bypassCSP: true,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      await context.route("**/_allauth/**", route => route.fulfill({
        status: 200, contentType: "application/json", body: JSON.stringify({ status: 401, data: {}, meta: { is_authenticated: false } }),
      }));
      await context.route("**/api/v1/**", route => route.fulfill({
        status: 503, contentType: "application/json", body: JSON.stringify({ detail: "offline" }),
      }));
      const pairs = Object.entries(clip.seed);
      await context.addInitScript(list => {
        if (!sessionStorage.getItem("intro-media-seeded")) {
          for (const [key, value] of list) localStorage.setItem(key, value);
          sessionStorage.setItem("intro-media-seeded", "1");
        }
      }, pairs);
      const page = await context.newPage();
      await page.goto(BASE + clip.path);
      await page.locator("main#main").waitFor();
      const crop = phone ? PHONE.crop : await cropFor(page);
      const dir = await mkdtemp(join(tmpdir(), `intro-landing-${name}-`));
      const reel = new Reel(page, { dir, crop, inset: phone ? PHONE.inset : 0, touch: phone });
      await reel.init();
      const done = await clip.record(page, reel);
      await done.check();
      const file = phone ? `${name}-phone` : name;
      const mp4 = await encode(reel, { name: file, outDir, maxKB: MAX_KB, ffmpeg: FFMPEG, attempts: SIZES[DEVICE].attempts });
      const webp = await encodePoster(reel, { name: file, outDir, ffmpeg: FFMPEG, size: SIZES[DEVICE].poster });
      const seconds = reel.frames.reduce((sum, f) => sum + f.ms, 0) / 1000;
      report.push(`${file}: ${seconds.toFixed(2)}s, ${mp4.size}, mp4 crf ${mp4.crf}, webp q${webp.quality}`);
      if (keepFrames) console.log(`프레임 보존: ${dir}`);
      else await rm(dir, { recursive: true, force: true });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(report.join("\n"));
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
