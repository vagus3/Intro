// 실행: npm test  (고객센터 FAQ·검색·메일 규칙. ./x.ts 상대 경로로만 가져온다)
import assert from "node:assert/strict";
import { test } from "node:test";

import { FAQ, FAQ_CATEGORIES, type FaqEntry } from "./help-faq.ts";
import { faqIdFromHash, highlightSegments, normalizeForSearch, queryTokens, searchFaq, type Segment } from "./help-search.ts";
import {
  buildMailto,
  copyText,
  EMPTY_DRAFT,
  INQUIRY_CATEGORIES,
  type InquiryDraft,
  cleanDraft,
  validateDraft,
} from "./help-mail.ts";

const show = (segments: Segment[]) => segments.map((s) => (s.hit ? `[${s.text}✓]` : `[${s.text}]`)).join("");

const draft = (overrides: Partial<InquiryDraft> = {}): InquiryDraft => ({
  category: "account",
  subject: "탈퇴 후 재가입",
  body: "탈퇴한 뒤 같은 이메일로 다시 가입할 수 있나요?",
  ...overrides,
});

test("FAQ 데이터: id 형식과 중복, 분류, 필수 항목", () => {
  const ids = FAQ.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/);
  assert.ok(FAQ.length >= 15 && FAQ.length <= 25, `FAQ 개수 ${FAQ.length}`);
  for (const category of FAQ_CATEGORIES) {
    assert.ok(FAQ.some((entry) => entry.category === category.id), category.id);
  }
  for (const id of ["supported", "edit", "storage"]) assert.ok(ids.includes(id), id);
});

test("FAQ 데이터: 링크는 내부 경로이고 문구는 비지 않으며 Vercel이 없다", () => {
  for (const entry of FAQ) {
    for (const link of entry.links ?? []) {
      assert.ok(link.href.startsWith("/") && !link.href.startsWith("//"), link.href);
    }
    for (const copy of [entry.q, entry.a, ...(entry.links ?? []).map((link) => link.label)]) {
      for (const text of copy) {
        assert.ok(text.trim().length > 0);
        assert.ok(!text.includes("Vercel"));
      }
    }
  }
  for (const category of FAQ_CATEGORIES) assert.ok(category.label.every((text) => text.trim().length > 0));
});

test("문의 분류는 FAQ 분류 7개와 other 순서다", () => {
  assert.deepEqual(
    INQUIRY_CATEGORIES.map((item) => item.id),
    [...FAQ_CATEGORIES.map((item) => item.id), "other"],
  );
});

test("정규화: 전각·대소문자·띄어쓰기를 무시한다", () => {
  assert.equal(normalizeForSearch("Ｃｈｒｏｍｅ  확장"), "chrome확장");
  assert.equal(normalizeForSearch("자동　작성"), "자동작성");
});

test("검색어 나누기: 공백으로 나누고 중복과 길이, 개수를 제한한다", () => {
  assert.deepEqual(queryTokens("  PC   크롬 pc "), ["pc", "크롬"]);
  assert.deepEqual(queryTokens(""), []);
  assert.equal(queryTokens("a b c d e f g h i j").length, 8);
  assert.equal(queryTokens("x".repeat(60))[0]?.length, 40);
});

test("검색: 검색어가 없고 all이면 23개가 원래 순서", () => {
  const s = searchFaq(FAQ, "", "all", "ko");
  assert.equal(s.results.length, FAQ.length);
  assert.deepEqual(
    s.results.map((entry) => entry.id),
    FAQ.map((entry) => entry.id),
  );
  assert.equal(s.counts.all, FAQ.length);
});

test("검색: 분류 필터와 개수", () => {
  assert.equal(searchFaq(FAQ, "", "japan", "ko").results.length, 2);
  const chrome = searchFaq(FAQ, "chrome", "all", "ko");
  const ids = chrome.results.map((entry) => entry.id);
  assert.ok(ids.includes("supported") && ids.includes("install"));
  assert.ok(chrome.counts.autofill >= 2);
  assert.equal(searchFaq(FAQ, "chrome", "japan", "ko").results.length, chrome.counts.japan);
});

test("검색: 한국어 낱말과 붙여 쓴 검색어", () => {
  assert.ok(searchFaq(FAQ, "자동작성", "all", "ko").results.length >= 1);
  assert.equal(searchFaq(FAQ, "첨부 파일", "all", "ko").results[0]?.id, "attachments");
  const none = searchFaq(FAQ, "없는질문xyz", "all", "ko");
  assert.equal(none.results.length, 0);
  assert.equal(none.counts.all, 0);
});

test("검색: 영어 표시에서는 영어 질문으로 찾고, 한국어에서는 찾지 않는다", () => {
  assert.equal(searchFaq(FAQ, "attachments", "all", "en").results[0]?.id, "attachments");
  assert.equal(searchFaq(FAQ, "attachments", "all", "ko").results.length, 0);
});

test("검색: 질문 일치가 답 일치보다 앞선다", () => {
  const fixture: FaqEntry[] = [
    { id: "answer-only", category: "start", q: ["다른 질문", "Other"], a: ["alpha 답", "alpha answer"] },
    { id: "question-hit", category: "start", q: ["alpha 질문", "alpha question"], a: ["답", "answer"] },
  ];
  const s = searchFaq(fixture, "alpha", "all", "ko");
  assert.deepEqual(
    s.results.map((entry) => entry.id),
    ["question-hit", "answer-only"],
  );
});

test("강조: 조각을 이으면 원문과 같고, 맞는 구간만 표시한다", () => {
  const cases: [string, string[], string][] = [
    ["PC Chrome(106 이상)", ["chrome"], "[PC ][Chrome✓][(106 이상)]"],
    ["빈칸 자동 작성을", queryTokens("자동작성"), "[빈칸 ][자동 작성✓][을]"],
    ["ＰＣ 크롬", ["pc"], "[ＰＣ✓][ 크롬]"],
    ["자동 작성", ["자동", "동작"], "[자동 작✓][성]"],
    ["a(b)*c", queryTokens("(b)*"), "[a][(b)*✓][c]"],
    ["😀 chrome", ["chrome"], "[😀 ][chrome✓]"],
  ];
  for (const [text, tokens, expected] of cases) {
    const segments = highlightSegments(text, tokens);
    assert.equal(show(segments), expected, text);
    assert.equal(segments.map((s) => s.text).join(""), text);
  }
});

test("강조: 토큰이 없으면 조각 하나", () => {
  assert.deepEqual(highlightSegments("abc", []), [{ text: "abc", hit: false }]);
});

test("해시: #faq-<id>만 인식한다", () => {
  assert.equal(faqIdFromHash("#faq-storage", FAQ), "storage");
  assert.equal(faqIdFromHash("#faq-nope", FAQ), null);
  assert.equal(faqIdFromHash("#storage", FAQ), null);
  assert.equal(faqIdFromHash("", FAQ), null);
});

test("초안: 빈 초안은 세 필드가 모두 required", () => {
  assert.deepEqual(validateDraft(EMPTY_DRAFT), { category: "required", subject: "required", body: "required" });
});

test("초안: 정리 규칙과 길이 규칙", () => {
  assert.equal(cleanDraft({ ...EMPTY_DRAFT, subject: "  탈퇴   후\n재가입 " }).subject, "탈퇴 후 재가입");
  assert.equal(cleanDraft({ ...EMPTY_DRAFT, body: "\r\n가\r\n나  \r\n" }).body, "가\n나");
  assert.equal(validateDraft(draft({ body: "가나다라마" })).body, "short");
  assert.equal(validateDraft(draft({ body: "가".repeat(3001) })).body, "long");
  assert.equal(validateDraft(draft({ subject: "나".repeat(101) })).subject, "long");
  assert.deepEqual(validateDraft(draft({ body: "😀".repeat(10) })), {});
});

test("메일: 짧은 초안은 잘리지 않고 제목과 본문 형식이 맞다", () => {
  const { href, truncated } = buildMailto(draft({ body: "첫 줄\r\n둘째 줄 입니다" }), "ko");
  assert.equal(truncated, false);
  const url = new URL(href);
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.searchParams.get("subject"), "[intro 문의] 계정·보안·탈퇴 · 탈퇴 후 재가입");
  const body = url.searchParams.get("body") ?? "";
  assert.ok(body.includes("\r\n둘째 줄"));
  assert.ok(body.endsWith("분류: 계정·보안·탈퇴\r\nintro 고객센터에서 작성한 메일이에요."));
  assert.ok(href.includes("%0D%0A"));
  assert.ok(!/[ \n]/.test(href));
});

test("메일: 기호가 들어간 내용도 그대로 풀린다", () => {
  const { href } = buildMailto(draft({ body: "A&B?C#D=E%F+G" }), "ko");
  assert.ok(href.includes("%2B"));
  assert.ok((new URL(href).searchParams.get("body") ?? "").startsWith("A&B?C#D=E%F+G"));
});

test("메일: 긴 내용은 2,000자 안에 잘리고 안내와 꼬리를 담는다", () => {
  const { href, truncated } = buildMailto(draft({ body: "가".repeat(3000), subject: "나".repeat(100) }), "ko");
  assert.equal(truncated, true);
  assert.ok(href.length <= 2000);
  const body = new URL(href).searchParams.get("body") ?? "";
  assert.ok(body.includes("앞부분만 담았어요"));
  assert.ok(body.endsWith("분류: 계정·보안·탈퇴\r\nintro 고객센터에서 작성한 메일이에요."));
});

test("메일: 잘못된 서로게이트가 있어도 예외가 없다", () => {
  assert.doesNotThrow(() => buildMailto(draft({ subject: "x\uD800", body: "가나다라마바사아자차\uD800" }), "ko"));
});

test("메일: 영어 제목은 [intro inquiry]로 시작한다", () => {
  const { href } = buildMailto(draft(), "en");
  assert.ok((new URL(href).searchParams.get("subject") ?? "").startsWith("[intro inquiry]"));
});

test("복사: 잘리지 않은 전체 내용을 담는다", () => {
  const text = copyText(draft({ body: "가".repeat(3000) }), "ko");
  assert.ok(text.includes("가".repeat(3000)));
});
