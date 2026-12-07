// 랜딩 영상용 프레임 녹화기. 화면을 장면마다 PNG로 찍고, 보여 줄 시간(ms)을 붙여 ffmpeg로 인코딩한다.
// Playwright recordVideo는 쓰지 않는다(VP8 재인코딩으로 글자가 흐려지고 시간이 매번 달라지기 때문).
import { mkdir, writeFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// 브라우저 안에서 실행한다. 바깥 변수를 쓰지 않는다.
function placeCursor({ x, y, ring, hidden }) {
  const host = document.querySelector("dialog[open]") ?? document.body; // 모달(top layer) 위에도 보이게
  let cursor = document.getElementById("rec-cursor");
  if (!cursor) {
    cursor = document.createElement("div");
    cursor.id = "rec-cursor";
    cursor.setAttribute("aria-hidden", "true");
    cursor.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none";
    cursor.innerHTML = '<span data-ring style="position:absolute;left:-16px;top:-16px;width:32px;height:32px;border-radius:50%;border:2px solid #344dbe;background:rgb(52 77 190 / .16);opacity:0"></span>'
      + '<svg width="24" height="24" viewBox="0 0 24 24" style="position:absolute;left:-4px;top:-2.5px;overflow:visible;filter:drop-shadow(0 1px 1.5px rgb(23 36 58 / .45))">'
      + '<path d="M4 2.5v16.2l4.3-4.1 2.9 6.6 2.9-1.3-2.9-6.5h6z" fill="#fff" stroke="#17243a" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  }
  if (cursor.parentNode !== host) host.append(cursor);
  cursor.style.display = hidden ? "none" : "block";
  cursor.style.transform = `translate(${x}px, ${y}px)`;
  const r = cursor.querySelector("[data-ring]");
  r.style.opacity = ring ? String(ring.opacity) : "0";
  r.style.transform = `scale(${ring ? ring.scale : 1})`;
}

export class Reel {
  constructor(page, { dir, crop }) {
    this.page = page;
    this.dir = resolve(dir);
    this.crop = crop;           // {x,y,width,height} 뷰포트 CSS px
    this.frames = [];           // {file, ms}
    this.pos = { x: crop.x + crop.width - 48, y: crop.y + crop.height * 0.5 };
    this.count = 0;
    this.ring = null;           // 클릭 링 상태
    this.hidden = false;        // 포스터를 찍을 때만 커서를 숨긴다
  }

  async init() {
    await mkdir(this.dir, { recursive: true });
  }

  async settle() {
    await this.page.evaluate(() => new Promise(done => {
      requestAnimationFrame(() => requestAnimationFrame(() => document.fonts.ready.then(() => done())));
    }));
  }

  async cursor() {
    await this.page.evaluate(placeCursor, { x: this.pos.x, y: this.pos.y, ring: this.ring, hidden: this.hidden });
  }

  async frame(ms) {
    await this.settle();
    await this.cursor();
    const file = join(this.dir, `f${String(this.count++).padStart(4, "0")}.png`);
    await this.page.screenshot({ path: file, clip: this.crop, animations: "disabled" });
    this.frames.push({ file, ms });
  }

  async hold(ms) {
    await this.frame(ms);
  }

  async moveTo(x, y, { steps = 12, ms = 40 } = {}) {
    const sx = this.pos.x, sy = this.pos.y;
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      const nx = sx + (x - sx) * t, ny = sy + (y - sy) * t;
      await this.page.mouse.move(nx, ny);
      this.pos = { x: nx, y: ny };
      await this.frame(ms);
    }
  }

  async click(locator, { steps = 12 } = {}) {
    await locator.click({ trial: true });
    const box = await locator.boundingBox();
    if (!box) throw new Error("클릭할 요소의 위치를 찾지 못했습니다.");
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await this.moveTo(x, y, { steps });
    this.ring = { scale: 0.6, opacity: 0.9 };
    await this.frame(40);
    this.ring = { scale: 1, opacity: 0.6 };
    await this.frame(40);
    await this.page.mouse.click(x, y);
    this.ring = null;
  }

  async type(text, { perFrame = 2, ms = 80 } = {}) {
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i += perFrame) {
      await this.page.keyboard.type(chars.slice(i, i + perFrame).join(""));
      await this.frame(ms);
    }
  }

  // 프레임 없이 요소의 윗변을 crop.y + offset에 맞춘다.
  async alignTop(locator, offset = 24) {
    const top = await locator.evaluate(el => el.getBoundingClientRect().top);
    const delta = top - (this.crop.y + offset);
    await this.page.evaluate(d => window.scrollBy({ top: d, behavior: "instant" }), delta);
  }

  async scrollBy(delta, { steps = 8, ms = 40 } = {}) {
    const start = await this.page.evaluate(() => window.scrollY);
    for (let i = 1; i <= steps; i++) {
      const y = start + delta * ease(i / steps);
      await this.page.evaluate(v => window.scrollTo({ top: v, behavior: "instant" }), y);
      await this.frame(ms);
    }
  }

  async scrollIntoCrop(locator, { align = "start", margin = 24, steps = 8, ms = 40 } = {}) {
    const box = await locator.boundingBox();
    if (!box) throw new Error("스크롤할 요소의 위치를 찾지 못했습니다.");
    const { y, height } = this.crop;
    let delta;
    if (align === "start") delta = box.y - (y + margin);
    else if (align === "end") delta = box.y + box.height - (y + height - margin);
    else delta = box.y + box.height / 2 - (y + height / 2);
    await this.scrollBy(delta, { steps, ms });
  }

  // iframe 문서를 맨 아래까지 부드럽게 내린다.
  async scrollFrame(frame, { steps = 12, ms = 40 } = {}) {
    const start = await frame.evaluate(() => window.scrollY);
    const end = await frame.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    if (end <= start) return;
    for (let i = 1; i <= steps; i++) {
      const y = start + (end - start) * ease(i / steps);
      await frame.evaluate(v => window.scrollTo({ top: v, behavior: "instant" }), y);
      await this.frame(ms);
    }
  }

  // 포스터: 커서 없이 같은 clip으로 한 장을 찍는다. 영상 프레임에는 넣지 않는다.
  async posterShot() {
    await this.settle();
    this.hidden = true;
    await this.cursor();
    this.poster = join(this.dir, "poster.png");
    await this.page.screenshot({ path: this.poster, clip: this.crop, animations: "disabled" });
    this.hidden = false;
  }

  async park() {
    await this.moveTo(this.crop.x + this.crop.width - 48, this.crop.y + this.crop.height * 0.5, { steps: 6 });
  }
}

// ffconcat 목록을 만들고 MP4를 인코딩한다. maxKB를 넘으면 더 낮은 화질로 다시 시도한다.
export async function encode(reel, { name, outDir, maxKB, ffmpeg = "ffmpeg" }) {
  const list = join(reel.dir, "frames.ffconcat");
  const lines = ["ffconcat version 1.0"];
  for (const { file, ms } of reel.frames) {
    lines.push(`file '${file}'`, `duration ${(ms / 1000).toFixed(3)}`);
  }
  lines.push(`file '${reel.frames.at(-1).file}'`);
  await writeFile(list, lines.join("\n") + "\n");

  const mp4 = join(outDir, `${name}.mp4`);
  const attempts = [[1200, 800, 27], [1200, 800, 30], [1200, 800, 33], [960, 640, 30], [960, 640, 33]];
  for (const [w, h, crf] of attempts) {
    await run(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
      "-vf", `fps=25,scale=${w}:${h}:flags=lanczos,format=yuv420p`,
      "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", String(crf), "-g", "250",
      "-x264-params", "scenecut=0", "-movflags", "+faststart", "-an", mp4], { maxBuffer: 1 << 24 });
    if ((await stat(mp4)).size / 1024 <= maxKB) return { mp4, size: w + "x" + h, crf };
  }
  throw new Error(`${name}: 대본의 정지·스크롤 프레임을 줄이세요(${maxKB}KB 이하가 되지 않았습니다).`);
}

export async function encodePoster(reel, { name, outDir, ffmpeg = "ffmpeg", maxKB = 120 }) {
  const webp = join(outDir, `${name}.webp`);
  for (const quality of [80, 70, 60]) {
    await run(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", reel.poster,
      "-vf", "scale=1200:800:flags=lanczos", "-c:v", "libwebp", "-preset", "text", "-quality", String(quality),
      "-compression_level", "6", webp]);
    if ((await stat(webp)).size / 1024 <= maxKB) return { webp, quality };
  }
  throw new Error(`${name}: 포스터가 ${maxKB}KB 이하가 되지 않았습니다.`);
}
