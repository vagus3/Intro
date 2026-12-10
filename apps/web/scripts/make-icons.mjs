/**
 * 앱 아이콘 PNG를 src/app/icon.svg에서 다시 만든다(로고를 바꾼 뒤 실행).
 *   node scripts/make-icons.mjs src/app/icon.svg public
 * apple-touch-icon(180)은 만든 뒤 src/app/apple-icon.png로 옮긴다(Next.js 파일 규칙으로 <link>가 붙음).
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const [svgPath, outDir] = process.argv.slice(2);
const source = readFileSync(svgPath, "utf8");
const inner = source.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const art = inner.replace(/<rect width="64" height="64" rx="14" fill="#eef1eb"\/>/, "");
const BG = "#eef1eb";

const variants = [
  // 기본: 둥근 배경 그대로(모서리는 투명)
  { file: "icon-192.png", size: 192, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>` },
  { file: "icon-512.png", size: 512, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>` },
  // iOS 홈 화면: 투명을 검게 칠하므로 꽉 찬 정사각 배경(모서리는 iOS가 둥글게)
  { file: "apple-touch-icon.png", size: 180, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${BG}"/>${art}</svg>` },
  // 안드로이드 maskable: 안전 영역(가운데 80% 원) 안에 들어오도록 그림을 줄인다
  { file: "icon-maskable-512.png", size: 512, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${BG}"/><g transform="translate(32 32) scale(.74) translate(-32 -32)">${art}</g></svg>` },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const { file, size, svg } of variants) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `${outDir}/${file}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
