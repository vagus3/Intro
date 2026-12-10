import assert from "node:assert/strict";
import { test } from "node:test";

import { empty } from "./resume.ts";
import { blankEntry, type ResumeRecord } from "./experiences.ts";
import { localize, emptyVersion, type TranslatedVersion } from "./translated.ts";
import type { VaultItem } from "./vault-items.ts";
import { DEFAULT_PRINT_OPTIONS, printDocument, printTitle } from "./resume-print.ts";

const record: ResumeRecord = {
  profile: {
    ...empty,
    name: "김지원", nameEnGiven: "Jiwon", nameEnFamily: "Kim", birthDate: "2002-03-04", phone: "010-1234-5678", email: "jiwon@example.com",
    region: "서울특별시", city: "관악구", addressDetail: "관악로 1", school: "한빛대학교", major: "컴퓨터공학과",
    body: "사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다.", motivation: "현장의 대기 시간을 줄이고 싶습니다.", portfolio: "https://github.com/jiwon",
  },
  entries: [
    { ...blankEntry("career", "career-main"), title: "가온물류", role: "프론트엔드 인턴", period: "2025.07 – 2025.12", action: "- 배차 대시보드 가상 스크롤\n• 접근성 점검", result: "첫 화면 4.2초 → 1.6초", links: [{ id: "l1", url: "javascript:alert(1)" }] },
    { ...blankEntry("project", "project-main"), title: "점자 지도 웹앱", role: "팀장", action: "Next.js 지도", links: [{ id: "l2", url: "https://map.example.com" }] },
    blankEntry("project", "empty-one"),
  ],
};
const base: Omit<VaultItem, "id" | "kind" | "title"> = { level: "", category: "", org: "", period: "", links: [], star: null, tags: [], detail: "", updated: "" };
const items: VaultItem[] = [
  { ...base, id: "s1", kind: "skill", title: "React", level: "confident" },
  { ...base, id: "s2", kind: "skill", title: "Python", level: "learning" },
  { ...base, id: "a1", kind: "activity", title: "교내 해커톤 우수상", category: "award", period: "2025.05", star: { situation: "", task: "", action: "지도 개발", result: "우수상" } },
  { ...base, id: "t1", kind: "trait", title: "끝까지 파고드는 끈기" },
];

test("printDocument: 기본은 연락처·거주지만, 생년월일·상세 주소는 켤 때만", () => {
  const doc = printDocument(record, record, items, DEFAULT_PRINT_OPTIONS);
  assert.equal(doc.name, "김지원");
  assert.equal(doc.subName, "Jiwon Kim");
  assert.deepEqual(doc.contact.map(row => row.value), ["010-1234-5678", "jiwon@example.com", "서울특별시 관악구", "https://github.com/jiwon"]);
  const all = printDocument(record, record, items, { ...DEFAULT_PRINT_OPTIONS, birthDate: true, address: "full", contact: false });
  assert.deepEqual(all.contact.map(row => row.label), ["생년월일", "주소", "링크"]);
  assert.equal(all.contact[1].value, "서울특별시 관악구 관악로 1");
  assert.equal(printDocument(record, record, items, { ...DEFAULT_PRINT_OPTIONS, address: "none" }).contact.some(row => row.label === "주소"), false);
});

test("printDocument: 경력·프로젝트는 줄마다 글머리표 항목, 빈 항목과 안전하지 않은 링크는 뺀다", () => {
  const doc = printDocument(record, record, items, DEFAULT_PRINT_OPTIONS);
  assert.deepEqual(doc.careers[0].lines, ["배차 대시보드 가상 스크롤", "접근성 점검", "첫 화면 4.2초 → 1.6초"]);
  assert.deepEqual(doc.careers[0].links, []);
  assert.deepEqual(doc.projects.map(entry => entry.id), ["project-main"]);
  assert.deepEqual(doc.projects[0].links, ["https://map.example.com/"]);
  assert.deepEqual(doc.education, { school: "한빛대학교", major: "컴퓨터공학과" });
  assert.equal(doc.intro, "사용자의 대기 시간을 줄이는 프론트엔드 개발자입니다.");
  assert.equal(doc.motivation, "", "지원 동기는 켤 때만");
});

test("printDocument: 보관함 기술은 수준별로, 활동·강점은 한국어판에만", () => {
  const doc = printDocument(record, record, items, DEFAULT_PRINT_OPTIONS);
  assert.deepEqual(doc.skills, [{ level: "자신 있음", names: ["React"] }, { level: "배우는 중", names: ["Python"] }]);
  assert.deepEqual(doc.activities, [{ title: "교내 해커톤 우수상", meta: "수상 · 2025.05", detail: "우수상" }]);
  assert.deepEqual(doc.strengths, ["끝까지 파고드는 끈기"]);
  const off = printDocument(record, record, items, { ...DEFAULT_PRINT_OPTIONS, library: false });
  assert.equal(off.skills.length + off.activities.length + off.strengths.length, 0);
});

test("printDocument: 영문판은 번역한 글만, 이름은 영문, 연락처는 원본, 빠진 항목 수를 알린다", () => {
  const version: TranslatedVersion = { ...emptyVersion, profile: { body: "Frontend developer." }, entries: { "career-main": { title: "Gaon Logistics", role: "Frontend Intern", action: "Virtual scrolling" } }, sources: {} };
  const english = localize(record, version, "en");
  const doc = printDocument(english, record, items, { ...DEFAULT_PRINT_OPTIONS, lang: "en" });
  assert.equal(doc.name, "Jiwon Kim");
  assert.equal(doc.subName, "");
  assert.equal(doc.contact[0].label, "Phone");
  assert.equal(doc.careers[0].title, "Gaon Logistics");
  assert.equal(doc.projects.length, 0);
  assert.equal(doc.untranslated, 1, "번역하지 않은 프로젝트 하나가 빠졌다");
  assert.deepEqual(doc.skills.map(group => group.level), ["Proficient", "Learning"]);
  assert.equal(doc.activities.length, 0);
  assert.equal(doc.education, null, "학교·전공 번역이 없으면 학력을 넣지 않는다");
});

test("printDocument·printTitle: 빈 이력서와 파일 이름", () => {
  const blank: ResumeRecord = { profile: empty, entries: [blankEntry("career", "c"), blankEntry("project", "p")] };
  assert.equal(printDocument(blank, blank, [], DEFAULT_PRINT_OPTIONS).empty, true);
  assert.equal(printTitle({ name: "김지원", lang: "ko" }), "김지원_이력서");
  assert.equal(printTitle({ name: "Jiwon/Kim", lang: "en" }), "JiwonKim_Resume");
  assert.equal(printTitle({ name: "", lang: "ja" }), "履歴書");
});
