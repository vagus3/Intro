// 실행: npm test  (이 파일은 ./x.ts 상대 경로로만 가져온다)
import assert from "node:assert/strict";
import { test } from "node:test";

import { postings } from "./mock-data.ts";
import { ACTION_LABEL, postingAction, shortDeadline, sortByDeadline, STATUS_LABEL } from "./posting-list.ts";

test("sortByDeadline은 마감 순서로 정렬하고 원본 순서는 바꾸지 않는다", () => {
  const before = postings.map((p) => p.id);
  assert.deepEqual(sortByDeadline(postings).map((p) => p.id), ["nuri-backend", "hanbit-frontend", "moa-intern", "sakura-web"]);
  assert.deepEqual(postings.map((p) => p.id), before);
});

test("postingAction은 상태와 마감에 따라 버튼 이름과 강조를 정한다", () => {
  assert.deepEqual(postingAction({ company: "누리소프트", status: "draft", dday: 1 }), {
    label: "이어 쓰기", ariaLabel: "누리소프트 지원서 이어 쓰기", primary: true,
  });
  assert.equal(postingAction({ company: "모아페이", status: "ready", dday: 6 }).label, "검토하기");
  assert.equal(postingAction({ company: "모아페이", status: "ready", dday: 6 }).primary, false);
  assert.equal(postingAction({ company: "한빛테크", status: "ready", dday: 3 }).primary, true);
  assert.deepEqual(postingAction({ company: "누리소프트", status: "submitted", dday: 1 }).label, "답변 보기");
  assert.equal(postingAction({ company: "누리소프트", status: "submitted", dday: 1 }).primary, false);
  assert.equal(postingAction({ company: "누리소프트", status: "passed", dday: 1 }).label, "답변 보기");
  assert.equal(postingAction({ company: "누리소프트", status: "passed", dday: 1 }).primary, false);
});

test("상태 라벨과 버튼 라벨 값이 맞다", () => {
  assert.deepEqual(STATUS_LABEL, { draft: "작성 중", ready: "제출 준비", submitted: "제출 완료", passed: "서류 합격" });
  assert.deepEqual(ACTION_LABEL, { draft: "이어 쓰기", ready: "검토하기", submitted: "답변 보기", passed: "답변 보기" });
});

test("shortDeadline은 날짜 부분만 남긴다", () => {
  assert.equal(shortDeadline("12월 2일 (수) 18:00"), "12월 2일");
  assert.equal(shortDeadline("12월 11일 (금)"), "12월 11일");
});
