import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPhoneVisitor } from "./phone-visitor.ts";

// [기기, 주 입력이 터치인가, screen.width, screen.height, 휴대폰 방문자인가]
const cases: [string, boolean, number, number, boolean][] = [
  ["아이폰 SE", true, 375, 667, true],
  ["아이폰 15", true, 393, 852, true],
  ["아이폰 15를 가로로(가로세로가 바뀌어 오는 브라우저)", true, 852, 393, true],
  ["아이폰 프로 맥스", true, 430, 932, true],
  ["갤럭시 S", true, 360, 780, true],
  ["7인치 태블릿", true, 600, 960, false],
  ["아이패드 미니", true, 744, 1133, false],
  ["아이패드 프로", true, 1024, 1366, false],
  ["PC 모니터", false, 1920, 1080, false],
  ["PC 브라우저를 200%로 확대(화면이 작게 계산됨)", false, 960, 540, false],
  ["트랙패드를 쓰는 터치 노트북", false, 1366, 768, false],
  ["터치만 쓰는 2-in-1(태블릿 모드)", true, 1280, 800, false],
  ["화면 크기를 알 수 없음", true, 0, 0, false],
];

describe("휴대폰 방문자: 주 입력이 터치이고 기기 화면의 짧은 쪽이 600px 미만", () => {
  for (const [device, coarsePointer, screenWidth, screenHeight, expected] of cases) {
    it(`${device} → ${expected ? "폰 화면" : "웹 화면"}`, () => {
      assert.equal(isPhoneVisitor({ coarsePointer, screenWidth, screenHeight }), expected);
    });
  }
});
