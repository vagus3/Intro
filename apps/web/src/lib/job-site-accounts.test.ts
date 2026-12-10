// 실행: npm test  (사이트 목록은 public/bridge/job-sites.json을 그대로 읽는다)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  accountLinks, accountStatus, applyChecks, markOpened, readAccounts, serializeAccounts, setJoined, summarizeAccounts, trackable,
  type SiteAccount,
} from "./job-site-accounts.ts";

type CatalogSite = { id: string; account: string; home: string; signup: string; login: string; domain: string; url: string };
const catalog: CatalogSite[] = JSON.parse(readFileSync(new URL("../../public/bridge/job-sites.json", import.meta.url), "utf8"));
const known = new Set(catalog.filter(site => trackable(site as never)).map(site => site.id));
const at = (minute: number) => `2026-12-11T05:${String(minute).padStart(2, "0")}:00.000Z`;

test("모든 사이트에 계정 종류와 주소가 있고, 확인한 주소는 사이트 도메인 안에 있다", () => {
  for (const site of catalog) {
    assert.ok(["site", "optional", "per-company", "none"].includes(site.account), site.id);
    if (trackable(site as never)) assert.match(site.home, /^https:\/\//, site.id + " home");
    for (const url of [site.signup, site.login].filter(Boolean)) {
      const host = new URL(url).hostname;
      assert.ok(host === site.domain || host.endsWith("." + site.domain), site.id + " " + url);
    }
  }
  // 회사마다 계정이 다른 Workday, 계정 없이 지원하는 Lever는 기록하지 않고 안내만 한다.
  assert.deepEqual(catalog.filter(site => !known.has(site.id)).map(site => site.id).sort(), ["lever", "workday"]);
});

test("가입·로그인 버튼: 확인한 주소만 바로 열고 나머지는 첫 화면을 연다", () => {
  const byId = (id: string) => catalog.find(site => site.id === id)!;
  assert.deepEqual(accountLinks(byId("linkedin")).map(link => link.kind), ["signup", "login"]);
  assert.deepEqual(accountLinks(byId("jobkorea")), [
    { kind: "signup", url: "https://www.jobkorea.co.kr/Join/M_Regist" },
    { kind: "login", url: "https://www.jobkorea.co.kr/Login/Login_Tot.asp?rDBName=GG&re_url=/" },
  ]);
  // 가입 주소만 알고 로그인 주소를 모르면 로그인은 첫 화면을 연다.
  assert.deepEqual(accountLinks({ home: "https://example.com/", signup: "https://example.com/join", login: "" }), [
    { kind: "signup", url: "https://example.com/join" },
    { kind: "login", url: "https://example.com/" },
  ]);
  // 가입과 로그인이 한 화면(원티드 OneID, MyGreenhouse)이면 버튼 하나
  assert.deepEqual(accountLinks(byId("wanted")).map(link => link.kind), ["both"]);
  assert.deepEqual(accountLinks(byId("greenhouse")), [{ kind: "both", url: "https://my.greenhouse.io/users/sign_in" }]);
  assert.deepEqual(accountLinks(byId("incruit")), [{ kind: "home", url: "https://www.incruit.com/" }]);
  assert.deepEqual(accountLinks(byId("workday")), []);
});

test("가입 페이지를 열면 기록하고, 가입함 표시는 열어 본 기록을 덮지 않고 올린다", () => {
  let list: SiteAccount[] = [];
  list = markOpened(list, "saramin", at(1));
  assert.deepEqual(list, [{ site: "saramin", state: "opened", session: "", checked: "", updated: at(1) }]);
  assert.equal(markOpened(list, "saramin", at(2)), list, "이미 있으면 같은 배열(저장하지 않음)");
  list = setJoined(list, "saramin", true, at(3));
  assert.equal(accountStatus(list[0]), "joined");
  assert.equal(markOpened(list, "saramin", at(4)), list, "가입함을 열어 봄으로 되돌리지 않음");
  assert.equal(setJoined(list, "saramin", true, at(5)), list);
  assert.deepEqual(setJoined(list, "saramin", false, at(6)), [], "끄면 기록을 지운다");
});

test("확장이 본 로그인 상태: 로그인이면 가입함으로 올리고, 이미 본 확인은 건너뛴다", () => {
  const opened = markOpened([], "doda", at(1));
  const signedIn = applyChecks(opened, [{ siteId: "doda", session: "in", checked: at(2) }], at(9), known);
  assert.deepEqual(signedIn, [{ site: "doda", state: "joined", session: "in", checked: at(2), updated: at(9) }]);
  assert.equal(accountStatus(signedIn[0]), "signed-in");
  assert.equal(applyChecks(signedIn, [{ siteId: "doda", session: "out", checked: at(2) }], at(10), known), signedIn, "같은 시각");
  const out = applyChecks(signedIn, [{ siteId: "doda", session: "out", checked: at(3) }], at(10), known);
  assert.equal(out[0].state, "joined", "로그아웃해도 가입 기록은 남는다");
  assert.equal(accountStatus(out[0]), "signed-out");

  // 처음 보는 사이트가 로그아웃으로 보이면 열어 본 것으로만 둔다.
  const fresh = applyChecks([], [{ siteId: "rikunabi", session: "out", checked: at(4) }], at(10), known);
  assert.deepEqual(fresh.map(item => [item.site, item.state, item.session]), [["rikunabi", "opened", "out"]]);
});

test("모르는 사이트·회사별 사이트·빈 결과·잘못된 시각은 반영하지 않는다", () => {
  const list: SiteAccount[] = [];
  const checks = [
    { siteId: "workday", session: "in" as const, checked: at(1) },
    { siteId: "example", session: "in" as const, checked: at(1) },
    { siteId: "saramin", session: "" as const, checked: at(1) },
    { siteId: "saramin", session: "in" as const, checked: "어제" },
  ];
  assert.equal(applyChecks(list, checks, at(2), known), list);
});

test("저장 형식: 아이디·비밀번호 같은 칸은 읽을 때 버리고, 같은 사이트는 하나만 남긴다", () => {
  const raw = JSON.stringify({ accounts: [
    { site: "wanted", state: "joined", session: "in", checked: at(1), updated: at(1), password: "secret", id: "me" },
    { site: "wanted", state: "opened", session: "", checked: "", updated: at(2) },
    { site: "lever", state: "joined", session: "", checked: "", updated: at(2) },
    { site: "incruit", state: "maybe", session: "", checked: "", updated: at(2) },
    { site: "incruit", state: "joined", session: "in", checked: "", updated: at(2) },
  ] });
  const list = readAccounts(raw, known);
  assert.deepEqual(list, [
    { site: "wanted", state: "joined", session: "in", checked: at(1), updated: at(1) },
    { site: "incruit", state: "joined", session: "", checked: "", updated: at(2) },
  ]);
  assert.equal(serializeAccounts([]), null);
  assert.deepEqual(readAccounts(serializeAccounts(list), known), list);
  assert.deepEqual(readAccounts("{", known), []);
  assert.deepEqual(summarizeAccounts(list, known), { total: known.size, joined: 2, signedIn: 1 });
});
