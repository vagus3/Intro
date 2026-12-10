// 실행: npm test  (Node 22.18+의 타입 제거 기능으로 TS를 그대로 실행)
import assert from "node:assert/strict";
import { test } from "node:test";

import { draft, fitSentences, type Field } from "./application-form.ts";
import { blankEntry, type ResumeRecord } from "./experiences.ts";
import { splitName, suggestKana, toHiragana } from "./japanese.ts";
import {
  emptyVersion as emptyJapanese, fieldState, fingerprint, localize, parseVersion as parseJapanese, serializeVersion as serializeJapanese,
  setTranslated as setJapanese, summarize, translationFields,
} from "./translated.ts";
import { empty } from "./resume.ts";

test("한국어 이름을 일본 지원서용 가타카나로 제안한다", () => {
  const cases: [string, string][] = [
    ["김지원", "キム ジウォン"], ["박지성", "パク チソン"], ["김연아", "キム ヨナ"], ["이민호", "イ ミンホ"],
    ["최지우", "チェ ジウ"], ["정우성", "チョン ウソン"], ["배용준", "ペ ヨンジュン"], ["손흥민", "ソン フンミン"],
    ["남궁민", "ナムグン ミン"], ["강다니엘", "カン ダニエル"], ["이 수현", "イ スヒョン"], ["황보혜정", "ファンボ ヘジョン"],
  ];
  for (const [name, expected] of cases) assert.equal(suggestKana(name), expected, name);
  assert.equal(suggestKana("Kim Jiwon"), "");
  assert.equal(suggestKana(""), "");
});

test("성과 이름을 나누고 히라가나로 바꾼다", () => {
  assert.deepEqual(splitName("김지원"), ["김", "지원"]);
  assert.deepEqual(splitName("선우"), ["선", "우"]);
  assert.deepEqual(splitName("キム　ジウォン"), ["キム", "ジウォン"]);
  assert.deepEqual(splitName("金智媛"), ["金智媛", ""]);
  assert.equal(toHiragana("キム ジウォン"), "きむ じうぉん");
});

function record(): ResumeRecord {
  return {
    profile:{...empty, name:"김지원", email:"jiwon@example.com", body:"사용자의 대기 시간을 줄이는 개발자입니다.", school:"한빛대학교"},
    entries:[{...blankEntry("career", "career-main"), title:"가온물류", role:"프론트엔드 인턴", action:"가상 스크롤을 적용했습니다.", result:"표시 시간을 4.2초에서 1.6초로 줄였습니다."},
      blankEntry("project", "project-main")],
  };
}

test("원문이 바뀐 일본어 항목과 아직 없는 항목을 구분한다", () => {
  const source = record();
  let version = setJapanese(emptyJapanese, "profile.body", "ユーザーの待ち時間を減らす開発者です。", source.profile.body);
  version = setJapanese(version, "entry.career-main.action", "仮想スクロールを導入しました。", "예전 원문");
  const fields = translationFields(source, version);
  const state = (path: string) => fieldState(fields.find(field => field.path === path)!, version);
  assert.equal(state("profile.body"), "current");
  assert.equal(state("entry.career-main.action"), "stale");
  assert.equal(state("entry.career-main.result"), "missing");
  assert.equal(state("profile.motivation"), "empty");
  // 비어 있는 프로젝트 칸은 번역 대상이 아니다.
  assert.ok(!fields.some(field => field.path.startsWith("entry.project-main")));
  const summary = summarize(source, version);
  assert.equal(summary.stale, 1);
  assert.ok(summary.pending.some(field => field.path === "profile.school"));
  assert.equal(fingerprint(" 같은 글 "), fingerprint("같은 글"));
});

test("일본어판은 연락처를 원본에서 가져오고, 번역이 없는 글 칸은 비워 둔다", () => {
  const source = record();
  let version = setJapanese(emptyJapanese, "entry.career-main.title", "ガオン物流", "가온물류");
  version = setJapanese(version, "profile.name", "キム ジウォン", "김지원");
  const japanese = localize(source, version);
  assert.equal(japanese.profile.email, "jiwon@example.com");
  assert.equal(japanese.profile.name, "キム ジウォン");
  assert.equal(japanese.profile.company, "ガオン物流");
  assert.equal(japanese.profile.body, "");
  assert.equal(japanese.entries[0].action, "");
  const restored = parseJapanese(serializeJapanese(version));
  assert.deepEqual(restored, version);
  assert.equal(serializeJapanese(emptyJapanese), null);
  assert.deepEqual(parseJapanese("{\"profile\":{\"body\":3},\"entries\":{\"x\":{\"title\":\"A\",\"bad\":1}}}"),
    {profile:{}, entries:{x:{title:"A"}}, sources:{}});
});

test("일본어 문장은 띄어 쓰지 않고, 제한을 넘는 문장에서 멈춘다", () => {
  const text = "仮想スクロールを導入しました。表示時間を4.2秒から1.6秒に短縮しました。チームで改善を続けました。";
  assert.equal(fitSentences(text, 40), "仮想スクロールを導入しました。表示時間を4.2秒から1.6秒に短縮しました。");
  assert.equal(fitSentences("첫 문장입니다. 아주아주아주아주 긴 두 번째 문장입니다. 짧음.", 20), "첫 문장입니다.");
});

test("일본어 이력서로 이름·읽기·경험 문장을 만든다", () => {
  const field = (kind: Field["kind"], label: string): Field => ({key:label, kind, label, value:"", max:-1});
  const profile = {...empty, name:"キム ジウォン", kana:"キム ジウォン", company:"ガオン物流", role:"フロントエンドインターン",
    action:"仮想スクロールを導入しました。", result:"表示時間を短縮しました。"};
  assert.equal(draft(field("familyName", "姓"), profile, "업무 먼저"), "キム");
  assert.equal(draft(field("givenKana", "メイ"), profile, "업무 먼저"), "ジウォン");
  assert.equal(draft(field("kana", "ふりがな"), profile, "업무 먼저"), "きむ じうぉん");
  assert.equal(draft(field("experience", "職務経歴"), profile, "업무 먼저"),
    "ガオン物流でフロントエンドインターンとして勤務しました。仮想スクロールを導入しました。表示時間を短縮しました。");
});

test("영문판 번역 대상에는 이름 칸이 없고, 영문판과 일본어판의 지문은 따로 관리한다", () => {
  const source: ResumeRecord = {profile:{...empty, name:"김지원", body:"소개", school:"한빛대학교"}, entries:[]};
  const english = translationFields(source, emptyJapanese, "en").map(field => field.path);
  assert.ok(!english.includes("profile.name") && !english.includes("profile.kana"));
  assert.ok(translationFields(source, emptyJapanese, "ja").some(field => field.path === "profile.kana"));
  const version = setJapanese(emptyJapanese, "profile.body", "Introduction", "소개");
  assert.equal(summarize(source, version, "en").current, 1);
  assert.equal(summarize(source, version, "en").missing, 1);
  const local = localize(source, version, "en");
  assert.equal(local.profile.body, "Introduction");
  assert.equal(local.profile.name, "Jiwon Kim");
  assert.equal(local.profile.kana, "");
});
