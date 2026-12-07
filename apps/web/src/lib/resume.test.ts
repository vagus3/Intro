// 실행: npm test  (이 파일은 ./x.ts 상대 경로로만 가져온다)
import assert from "node:assert/strict";
import { test } from "node:test";

import { draft, formatBirthDate, type Field } from "./application-form.ts";
import { blankEntry, maxEntries, readRecord, serializeRecord, type ResumeRecord } from "./experiences.ts";
import { localize, translationFields, emptyVersion as emptyJapanese } from "./translated.ts";
import {
  birthDateProblem, empty, emailProblem, englishFullName, fullAddress, labels, nameEnProblem, parseProfile, phoneProblem, postcodeProblem, profileKeys, residence,
  splitLegacyNameEn,
} from "./resume.ts";

const field = (kind: Field["kind"], extra: Partial<Field> = {}): Field => ({key: kind, kind, label: kind, value: "", max: -1, ...extra});
const base: ResumeRecord = {
  profile: {...empty, name: "김지원", nameEnGiven: "Jiwon", nameEnFamily: "Kim", birthDate: "1999-03-02", phone: "010-1234-5678",
    email: "jiwon@example.com", postcode: "08826", region: "서울특별시", city: "관악구", addressDetail: "관악로 1"},
  entries: [blankEntry("career", "career-main"), blankEntry("project", "project-main")],
};

test("새 인적 사항 키는 parse에서 문자열만 남기고 나머지는 빈 값", () => {
  const profile = parseProfile(JSON.stringify({nameEnFamily: "Kim", birthDate: 19990302, postcode: "08826", unknown: "x"}));
  assert.equal(profile.nameEnFamily, "Kim");
  assert.equal(profile.birthDate, "");
  assert.equal(profile.postcode, "08826");
  assert.equal(profile.addressDetail, "");
});

test("phone 라벨은 휴대폰 번호이고 새 키 6개가 라벨 목록에 있다", () => {
  assert.deepEqual(labels.phone, ["휴대폰 번호", "Mobile number"]);
  for (const key of ["nameEnGiven", "nameEnFamily", "birthDate", "postcode", "region", "city", "addressDetail"] as const) {
    assert.ok(profileKeys.includes(key), key);
    assert.equal(empty[key], "");
  }
});

test("serializeRecord → readRecord 왕복에서 새 키가 유지되고 링크의 남는 속성은 빠진다", () => {
  const record: ResumeRecord = {...base, entries: [{...blankEntry("career", "career-main"), title: "가온물류",
    links: [{id: "l1", url: "https://example.com", extra: "x"} as unknown as {id: string; url: string}]}, blankEntry("project", "project-main")]};
  const raw = serializeRecord(record);
  const back = readRecord(raw);
  assert.equal(back.profile.nameEnGiven, "Jiwon");
  assert.equal(back.profile.nameEnFamily, "Kim");
  assert.equal(back.profile.addressDetail, "관악로 1");
  assert.deepEqual(back.entries[0].links, [{id: "l1", url: "https://example.com"}]);
});

test("fullAddress와 residence는 빈 칸을 건너뛰고 우편번호는 주소에 넣지 않는다", () => {
  assert.equal(fullAddress(base.profile), "서울특별시 관악구 관악로 1");
  assert.equal(residence(base.profile), "서울특별시 관악구");
  assert.equal(fullAddress({region: "", city: " 관악구 ", addressDetail: ""}), "관악구");
  assert.equal(residence({region: "", city: ""}), "");
});

test("formatBirthDate는 네 가지 형식을 만들고 잘못된 입력은 빈 값", () => {
  assert.equal(formatBirthDate("1999-03-02", "iso"), "1999-03-02");
  assert.equal(formatBirthDate("1999-03-02", "compact"), "19990302");
  assert.equal(formatBirthDate("1999-03-02", "dot"), "1999.03.02");
  assert.equal(formatBirthDate("1999-03-02", "slash"), "1999/03/02");
  assert.equal(formatBirthDate("1999-03-02"), "1999.03.02");
  assert.equal(formatBirthDate("1999/03/02", "dot"), "");
  assert.equal(formatBirthDate("2024-02-30", "dot"), "");
  assert.equal(formatBirthDate("", "dot"), "");
});

test("검사 함수는 빈 값을 문제로 보지 않고 형식이 틀리면 문제로 본다", () => {
  assert.equal(phoneProblem(""), false);
  assert.equal(phoneProblem("010-1234-5678"), false);
  assert.equal(phoneProblem("12345"), true);
  assert.equal(emailProblem("jiwon@example.com"), false);
  assert.equal(emailProblem("jiwon@"), true);
  assert.equal(postcodeProblem("08826"), false);
  assert.equal(postcodeProblem("088-26"), true);
  assert.equal(birthDateProblem("2000-02-29"), false);
  assert.equal(birthDateProblem("1900-02-29"), true);
  assert.equal(birthDateProblem("1899-01-01"), true);
  assert.equal(birthDateProblem("1999/03/02"), true);
  assert.equal(nameEnProblem("Kim Jiwon"), false);
  assert.equal(nameEnProblem("김지원"), true);
});

test("draft: 주소·거주지·생년월일·영문 이름·우편번호가 지원서 칸에 맞게 나온다", () => {
  assert.equal(draft(field("address"), base.profile, ""), "서울특별시 관악구 관악로 1");
  assert.equal(draft(field("residence"), base.profile, ""), "서울특별시 관악구");
  assert.equal(draft(field("birthDate", {format: "compact"}), base.profile, ""), "19990302");
  assert.equal(draft(field("birthDate"), base.profile, ""), "1999.03.02");
  assert.equal(draft(field("nameEn"), base.profile, ""), "Kim Jiwon");
  assert.equal(draft(field("postcode"), base.profile, ""), "08826");
  assert.equal(draft(field("addressDetail"), base.profile, ""), "관악로 1");
});

test("번역 대상 목록에는 새 인적 사항 키가 없고 localize는 원본 값을 그대로 둔다", () => {
  const fields = translationFields(base, emptyJapanese);
  const paths = fields.map(item => item.path).join(" ");
  for (const key of ["nameEnGiven", "nameEnFamily", "birthDate", "postcode", "region", "city", "addressDetail", "phone", "email"]) {
    assert.equal(paths.includes("profile." + key), false, key);
  }
  const local = localize(base, emptyJapanese);
  assert.equal(local.profile.nameEnGiven, "Jiwon");
  assert.equal(local.profile.birthDate, "1999-03-02");
  assert.equal(local.profile.addressDetail, "관악로 1");
});

test("항목 한도 상수", () => {
  assert.equal(maxEntries, 100);
});

test("옛 영문 이름 한 칸을 성과 이름 두 칸으로 옮긴다", () => {
  assert.deepEqual(splitLegacyNameEn("Kim Jiwon", "김지원"), ["Kim", "Jiwon"]);
  assert.deepEqual(splitLegacyNameEn("Jiwon Kim", "김지원"), ["Kim", "Jiwon"]);
  assert.deepEqual(splitLegacyNameEn("Ji Won Lee", "이지원"), ["Lee", "Ji Won"]);
  assert.deepEqual(splitLegacyNameEn("Daniel Kang", ""), ["Daniel", "Kang"]);
  assert.deepEqual(splitLegacyNameEn("Kim", "김지원"), ["Kim", ""]);
  const migrated = parseProfile(JSON.stringify({name: "박서연", nameEn: "Seoyeon Park"}));
  assert.equal(migrated.nameEnFamily, "Park");
  assert.equal(migrated.nameEnGiven, "Seoyeon");
  const kept = parseProfile(JSON.stringify({name: "박서연", nameEn: "Old Value", nameEnGiven: "Seo", nameEnFamily: "Park"}));
  assert.equal(kept.nameEnGiven, "Seo");
});

test("영문 이름 한 칸과 영문 양식의 성·이름 칸", () => {
  assert.equal(englishFullName({nameEnGiven: "Jiwon", nameEnFamily: "Kim"}, true), "Kim Jiwon");
  assert.equal(englishFullName({nameEnGiven: "Jiwon", nameEnFamily: "Kim"}, false), "Jiwon Kim");
  const english = localize(base, emptyJapanese, "en");
  assert.equal(english.profile.name, "Jiwon Kim");
  assert.equal(draft(field("givenName"), english.profile, ""), "Jiwon");
  assert.equal(draft(field("familyName"), english.profile, ""), "Kim");
  assert.equal(draft(field("name"), english.profile, ""), "Jiwon Kim");
  const japaneseForm = {...base.profile};
  assert.equal(draft(field("familyName"), japaneseForm, ""), "김");
});
