function isPortal(url) {
  const hosted = url.protocol === "https:" && /^(?:intro-web-mocha|intro-(?:web-|[a-z0-9]+-)vagus3s-projects)\.vercel\.app$/.test(url.hostname);
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  return (hosted || local) && ["/apply-assist", "/dashboard", "/job-sites"].includes(url.pathname.replace(/\/$/, ""));
}

function connectPortal() {
  if (globalThis.introBridgeConnected) return;
  globalThis.introBridgeConnected = true;
  window.addEventListener("intro-form-request", async event => {
    const {id, request} = event.detail || {};
    if (!id || !request) return;
    try {
      const result = await chrome.runtime.sendMessage(request);
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id, ...result}}));
    } catch {
      window.dispatchEvent(new CustomEvent("intro-form-response", {detail:{id, error:"확장을 다시 연결해 주세요."}}));
    }
  });
}

const session = chrome.storage.session;
const keyFor = token => "form:" + token;
const launchKey = tabId => "launch:" + tabId;
const accountKey = siteId => "account:" + siteId;

let catalog = null;
async function jobSites() {
  catalog ??= fetch(chrome.runtime.getURL("job-sites.json")).then(reply => reply.json()).catch(error => { catalog = null; throw error; });
  return catalog;
}
function siteFor(sites, host) {
  const matches = domain => Boolean(domain) && (host === domain || host.endsWith("." + domain));
  return sites.find(site => [site.domain, ...(site.aliases || [])].some(matches));
}

// Runs inside the job site's tab after the user clicks the extension icon there.
// It returns only "in", "out" or "": never page text, names, IDs or cookies.
function introSessionHint() {
  const signedIn = /^(로그아웃|ログアウト|log ?out|sign ?out)$/i;
  const signedOut = /^(로그인|ログイン|log ?in|sign ?in|회원가입\s*[/·]\s*로그인|로그인\s*[/·]\s*회원가입|会員登録\s*[/・]\s*ログイン|ログイン\s*[/・]\s*会員登録)$/i;
  let loginVisible = false;
  for (const node of document.querySelectorAll("a, button, [role='button'], [role='menuitem'], input[type='submit'], input[type='button']")) {
    const text = node.getAttribute("aria-label") || (node instanceof HTMLInputElement ? node.value : node.textContent) || "";
    const label = text.replace(/\s+/g, " ").trim();
    if (!label || label.length > 24) continue;
    if (signedIn.test(label)) return "in";
    if (!loginVisible && signedOut.test(label)) {
      const box = node.getBoundingClientRect();
      loginVisible = box.width > 0 && box.height > 0;
    }
  }
  return loginVisible ? "out" : "";
}

// Remember the sign-in state of a catalog site (one account per site). Companies' own Workday
// portals and account-free boards are skipped.
async function checkAccount(tab, url) {
  const site = siteFor(await jobSites(), url.hostname);
  if (!site || (site.account !== "site" && site.account !== "optional")) return false;
  const [hint] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func:introSessionHint});
  if (hint?.result !== "in" && hint?.result !== "out") return false;
  await session.set({[accountKey(site.id)]:{siteId:site.id, session:hint.result, checked:new Date().toISOString()}});
  return true;
}

// A company's application may open in a child tab on its own hiring domain.
async function findLaunch(tab, portal) {
  const visited = new Set();
  while (tab && tab.id !== portal.id && !visited.has(tab.id)) {
    visited.add(tab.id);
    const key = launchKey(tab.id);
    const launch = (await session.get(key))[key];
    if (launch) {
      if (launch.portalId === portal.id && launch.portalDoc === portal.doc &&
          launch.origin === portal.origin && launch.until > Date.now()) return {key, launch};
      return null;
    }
    tab = tab.openerTabId == null ? null : await chrome.tabs.get(tab.openerTabId).catch(() => null);
  }
  return null;
}
function destination(tab) {
  return {tabId:tab.id, documentIds:[tab.doc]};
}
async function refreshPortal(portal) {
  await chrome.scripting.executeScript({target:destination(portal), func:() => window.dispatchEvent(new Event("intro-forms-changed"))});
}

chrome.action.onClicked.addListener(async tab => {
  try {
    const url = new URL(tab.url);
    if (isPortal(url)) {
      const [injection] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func:connectPortal});
      const portal = {id:tab.id, doc:injection.documentId, origin:url.origin};
      await session.set({portal});
      await chrome.action.setBadgeText({tabId:tab.id, text:"intro"});
      await refreshPortal(portal);
      return;
    }
    if (!["https:", "http:"].includes(url.protocol)) return;
    const checked = await checkAccount(tab, url).catch(() => false);
    const {portal} = await session.get("portal");
    if (!portal || portal.id === tab.id) {
      await chrome.action.setBadgeText({tabId:tab.id, text:checked ? "확인" : "intro?"});
      return;
    }
    await refreshPortal(portal);
    const [page] = await chrome.scripting.executeScript({
      target:{tabId:tab.id}, func:() => ({url:location.href, title:document.title})
    });
    const token = crypto.randomUUID();
    const journey = await findLaunch(tab, portal);
    const target = {id:tab.id, doc:page.documentId, url:page.result.url, title:page.result.title, token,
      portalId:portal.id, origin:portal.origin, siteId:journey?.launch.siteId, launchId:journey?.launch.launchId};
    const old = Object.entries(await session.get(null)).filter(([key, item]) =>
      key.startsWith("form:") && item.portalId === portal.id && item.origin === portal.origin && item.id === tab.id);
    await session.set({[keyFor(token)]:target});
    if (journey) await session.remove(journey.key);
    if (old.length) await session.remove(old.map(([key]) => key));
    await chrome.action.setBadgeText({tabId:tab.id, text:"연결"});
    await refreshPortal(portal);
  } catch {
    await chrome.action.setBadgeText({tabId:tab.id, text:"!"}).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const records = Object.entries(await session.get(null));
  const keys = records.filter(([key, item]) => key === launchKey(tabId) ||
    ((key.startsWith("form:") || key.startsWith("launch:")) && (item.id === tabId || item.portalId === tabId))).map(([key]) => key);
  if (keys.length) await session.remove(keys);
  const {portal} = await session.get("portal");
  if (portal && portal.id !== tabId && keys.length) await refreshPortal(portal).catch(() => {});
});

async function availableTargets(portal) {
  const records = Object.entries(await session.get(null)).filter(([key, item]) =>
    key.startsWith("form:") && item.portalId === portal.id && item.origin === portal.origin);
  const checked = await Promise.all(records.map(async ([key, item]) => {
    try {
      const [page] = await chrome.scripting.executeScript({target:destination(item), func:() => location.href});
      if (page.result === item.url) return item;
    } catch { /* Tabs may close or navigate between selection and use. */ }
    await session.remove(key);
    return null;
  }));
  return checked.filter(Boolean);
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  async function handle() {
    const {portal} = await session.get("portal");
    if (!portal || portal.id !== sender.tab?.id || portal.doc !== sender.documentId || new URL(sender.url).origin !== portal.origin)
      throw new Error("Intro 작업실에서 확장 아이콘을 눌러 다시 연결하세요.");
    const [page] = await chrome.scripting.executeScript({target:destination(portal), func:() => location.href});
    if (!isPortal(new URL(page.result))) throw new Error("Intro의 채용 사이트, 내 이력서 또는 채용 양식에 작성 화면을 여세요.");
    if (request.op === "status") {
      const targets = await availableTargets(portal);
      const accounts = Object.entries(await session.get(null)).filter(([key]) => key.startsWith("account:")).map(([, item]) => item);
      return {targets:targets.map(item => ({connection:item.token, host:new URL(item.url).host, title:item.title, path:new URL(item.url).pathname,
        siteId:item.siteId, launchId:item.launchId})), accounts};
    }
    if (request.op === "launch") {
      const sites = await jobSites();
      const site = sites.find(item => item.id === request.siteId);
      if (!site || typeof request.launchId !== "string" || !/^[a-f0-9-]{36}$/i.test(request.launchId))
        throw new Error("공고 사이트를 다시 선택하세요.");
      const tab = await chrome.tabs.create({url:site.url, active:true, windowId:sender.tab.windowId});
      await session.set({[launchKey(tab.id)]:{portalId:portal.id, portalDoc:portal.doc, origin:portal.origin,
        launchId:request.launchId, siteId:site.id, until:Date.now() + 600000}});
      return {};
    }
    if (!["read", "apply", "open"].includes(request.op)) throw new Error("지원하지 않는 요청이에요.");
    let target;
    if (request.connection) {
      target = (await session.get(keyFor(request.connection)))[keyFor(request.connection)];
    } else if (request.op === "read") {
      const targets = await availableTargets(portal);
      if (targets.length === 1) target = targets[0];
    }
    if (!target || target.portalId !== portal.id || target.origin !== portal.origin) throw new Error("지원서 탭을 연결하고 입력할 공고를 선택하세요.");
    const dest = destination(target);
    try {
      if (request.op === "open") {
        const [page] = await chrome.scripting.executeScript({target:dest, func:() => location.href});
        if (page.result !== target.url) throw new Error();
        const tab = await chrome.tabs.update(target.id, {active:true});
        if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, {focused:true});
        return {};
      }
      // The posting page must still be the one the user connected.
      const [top] = await chrome.scripting.executeScript({target:dest, func:() => location.href});
      if (top.result !== target.url) throw new Error();
      // Company career pages often embed the actual form (Greenhouse, Lever) in an iframe.
      // Read every frame we may access and remember the one with the most fields for the following apply.
      let frameId = target.frameId ?? 0;
      if (request.op === "read") {
        await chrome.scripting.executeScript({target:{tabId:target.id, allFrames:true}, files:["form.js"]}).catch(() =>
          chrome.scripting.executeScript({target:dest, files:["form.js"]}));
        const replies = await chrome.scripting.executeScript({target:{tabId:target.id, allFrames:true},
          func:operation => typeof accessIntroForm === "function" ? accessIntroForm(operation) : null, args:[request]}).catch(() => []);
        const usable = replies.filter(item => item.result && !item.result.error && Array.isArray(item.result.fields));
        const best = usable.reduce((chosen, item) => !chosen || item.result.fields.length > chosen.result.fields.length ||
          (item.result.fields.length === chosen.result.fields.length && item.frameId === 0) ? item : chosen, null);
        if (!best) throw new Error();
        frameId = best.frameId;
        await session.set({[keyFor(target.token)]:{...target, frameId}});
        return {...best.result, connection:target.token};
      }
      const frame = {tabId:target.id, frameIds:[frameId]};
      await chrome.scripting.executeScript({target:frame, files:["form.js"]});
      const [reply] = await chrome.scripting.executeScript({target:frame, func:operation => accessIntroForm(operation), args:[request]});
      if (!reply?.result || reply.result.error) throw new Error();
      return {...reply.result, connection:target.token};
    } catch {
      throw new Error("지원서 탭이 닫혔거나 주소가 바뀌었어요. 해당 페이지에서 다시 연결하세요.");
    }
  }
  handle().then(respond).catch(error => respond({error:error.message || "지원서 연결을 확인하세요."}));
  return true;
});
