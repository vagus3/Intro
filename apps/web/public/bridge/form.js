// Runs in the selected form's document. The extension and the sample forms use the same adapter.
function accessIntroForm(request) {
  // Checked in order: the first matching rule decides the field's kind.
  const rules = [
    ["body", /^(?:자기\s*소개(?:서)?(?:\s*(?:본문|내용))?|본인\s*소개|personal statement|cover letter|about (?:me|you|yourself)|(?:professional\s+)?summary|additional information)$|(?:본인|자신|자기 자신)(?:을|에 대해)\s*(?:간략히 |간단히 |자유롭게 )?소개|간단한 자기소개|자기소개를\s*(?:작성|부탁)|tell us about yourself|^(?:自己(?:PR|ＰＲ|紹介|アピール)(?:文)?|あなたの(?:強み|長所)|長所)$|自己(?:PR|ＰＲ)(?:を|して|について)|(?:あなた|ご自身)について(?:自由に)?(?:紹介|教えて)/i],
    // Japanese forms ask for the name and its reading (furigana), often split into family and given names.
    ["kana", /^(?:フリガナ|ふりがな|カナ|カナ氏名|氏名(?:カナ|フリガナ|ふりがな)|(?:氏名|お名前|名前)[(（](?:全角)?(?:カナ|カタカナ|フリガナ|ふりがな)[)）]|セイ\s*メイ)$/],
    ["familyKana", /^(?:セイ|せい|姓(?:カナ|フリガナ)|姓[(（](?:全角)?(?:カナ|カタカナ|フリガナ|ふりがな)[)）]|(?:フリガナ|ふりがな)[(（](?:姓|セイ|せい)[)）])$/],
    ["givenKana", /^(?:メイ|めい|名(?:カナ|フリガナ)|名[(（](?:全角)?(?:カナ|カタカナ|フリガナ|ふりがな)[)）]|(?:フリガナ|ふりがな)[(（](?:名|メイ|めい)[)）])$/],
    ["familyName", /^(?:姓|氏|名字|苗字|姓[(（]漢字[)）]|(?:氏名|お名前)[(（]姓[)）]|(?:legal\s+)?(?:last|family)\s*name|surname)$/i],
    ["givenName", /^(?:名|名[(（]漢字[)）]|(?:氏名|お名前)[(（]名[)）]|(?:legal\s+)?(?:first|given)\s*name|preferred first name)$/i],
    ["nameEn", /^(?:영문\s*(?:이름|성명|명)|(?:이름|성명)\s*[(（]\s*영문\s*[)）]|english\s*name|name\s*(?:in\s*english|[(（]\s*english\s*[)）])|ローマ字(?:氏名|表記)?|(?:氏名|お名前)\s*[(（]\s*(?:ローマ字|英字|英語|アルファベット)\s*[)）]|英字氏名|英文氏名)$/i],
    ["name", /^(성명|이름|지원자명|성명\(한글\)|(?:full\s+)?(?:legal\s+)?name|applicant name|your name|氏名|お名前|名前|(?:氏名|お名前)[(（](?:漢字|全角)[)）])$/i],
    ["email", /^(이메일(?: 주소)?|전자우편|e-?mail(?: address)?|メールアドレス|メール|Eメール(?:アドレス)?|電子メール(?:アドレス)?|(?:PC|携帯)メール(?:アドレス)?)$/i],
    ["phone", /^(연락처|전화번호|휴대폰(?: 번호)?|휴대전화(?:번호)?|(?:mobile\s+|cell\s+)?phone(?:\s*number)?|mobile|電話番号|携帯電話(?:番号)?|携帯番号|電話|連絡先(?:電話番号)?|TEL)$/i],
    ["birthDate", /^(?:생년월일|생일|출생일|date\s*of\s*birth|birth\s*date|birthday|dob|生年月日|誕生日)$/i],
    ["postcode", /^(?:우편\s*번호|postal\s*code|zip(?:\s*code)?|post\s*code|郵便番号|〒)$/i],
    ["addressDetail", /^(?:상세\s*주소|나머지\s*주소|주소\s*[(（]\s*상세\s*[)）]|address\s*line\s*2|番地(?:・建物名)?|番地以降|建物名(?:・部屋番号)?|住所\s*2)$/i],
    ["region", /^(?:시\s*[\/·・]\s*도|광역\s*시\s*[\/·・]\s*도|state|province|state\s*\/\s*province|prefecture|都道府県)$/i],
    ["city", /^(?:시\s*[\/·・]\s*군\s*[\/·・]\s*구|시군구|city|市区町村|市町村|市区郡)$/i],
    ["residence", /^(?:거주지|현\s*거주지|거주\s*지역|현재\s*거주지|residence|place\s*of\s*residence|(?:current\s+)?location(?:\s*\(city\))?|where are you (?:based|located)\??|居住地|お住まいの地域)$/i],
    ["address", /^(?:주소|현\s*주소|자택\s*주소|집\s*주소|거주지\s*주소|address|home\s*address|current\s*address|住所|現住所|現在の住所|ご住所)$/i],
    ["portfolio", /^(포트폴리오(?: (?:링크|주소|url))?|프로젝트 (?:링크|url)|portfolio(?: (?:link|url))?|project url|(?:personal\s+)?website|linkedin(?:\s*profile)?(?:\s*url)?|github(?:\s*(?:profile|url))?|ポートフォリオ(?:URL|サイト)?|作品(?:URL|集)|GitHub(?: ?URL)?)$/i],
    ["period", /^(활동 기간|근무 기간|프로젝트 기간|employment period|在籍期間|勤務期間|活動期間|プロジェクト期間|期間)$/i],
    ["project", /^(프로젝트명|프로젝트 이름|project name|プロジェクト名)$/i],
    ["major", /^(전공|전공명|major|discipline|field of study|area of study|学部|学科|学部学科|学部・学科|学部・学科・専攻|専攻|専攻・学科|研究科)$/i],
    ["school", /^(학교|학교명|대학명|최종학교|school(?: name)?|university|college|学校名|大学名|大学|在籍(?:大学|学校)名?|出身(?:大学|校)|最終学歴)$/i],
    ["company", /^(회사명|근무처|직장명|company(?: name)?|(?:current|most recent) (?:company|employer)|employer|会社名|企業名|勤務先名?|在籍企業名?|所属(?:企業|会社)名?)$/i],
    ["role", /^(직무|담당 직무|직책|(?:current |most recent )?(?:job )?title|current role|position|職種|担当職種|役職|職務|ポジション)$/i],
    ["motivation", /지원\s*동기|지원(?:한|하신|하게\s*된)\s*(?:이유|계기)|입사\s*후\s*(?:목표|포부)|motivation|why (?:do you want to (?:work|join)|are you interested|(?:are you )?(?:applying|interested))|why .{0,40}\b(?:join|work (?:at|for|with))\b|what (?:excites|interests) you|志望動機|志望理由|応募(?:の)?(?:動機|理由)|入社後に?(?:やりたい|実現したい|挑戦したい)|(?:当社|弊社)を(?:志望|選んだ)/i],
    ["experience", /프로젝트(?:를 수행한|에서의|를 진행한)?\s*경험|직무\s*경험|문제\s*해결\s*경험|경력\s*기술|경험\s*기술|work experience|project experience|学生時代に(?:最も)?力を入れた|ガクチカ|職務経歴|職務要約|これまでの(?:経験|業務)|業務経験|プロジェクト(?:の)?経験|取り組んだこと|頑張ったこと/i],
    ["result", /주요\s*성과|업무\s*성과|프로젝트\s*성과|achievements?|主な(?:実績|成果)|実績|成果/i],
    ["action", /담당\s*업무|수행\s*업무|수행\s*내용|주요\s*업무|responsibilit|担当業務|業務内容|主な業務|担当した業務|職務内容/i],
  ];
  // "500자 이내", "(공백 포함 1,000자)", "400字以内", "（全角200～400文字）": the last number is the upper limit.
  const limitPattern = /[(（【\[]?\s*(?:공백\s*(?:포함|제외)\s*)?(?:全角\s*)?(?:[\d０-９,，]+\s*[~～〜\-－]\s*)?([\d０-９,，]+)\s*(?:자|字|文字)(?!\s*(?:이상|以上))\s*(?:이내|以内|まで|以下|程度)?\s*[)）】\]]?/g;
  // English limits: "500 words max", "(max. 1,000 characters)", "Limit to 300 words". Minimums are ignored.
  const englishLimit = /[(\[]?\s*(?<!min(?:imum)?\.?\s*)(?:(?:max(?:imum)?\.?|up to|limit(?:ed)? to|no more than|under|less than)\s*:?\s*)?(?<![\d,])(\d[\d,]*)\s*(characters?|chars|words?)\b(?:\s*(?:max(?:imum)?|limit|or (?:less|fewer)))?\s*[)\]]?/gi;
  const englishMinimum = /[(\[]?\s*min(?:imum)?\.?\s*:?\s*\d[\d,]*\s*(?:characters?|chars|words?)\s*,?/gi;
  // Required/optional badges: "（必須）", "[필수]", or a "必須" tag rendered right after the label text.
  const required = /[(（【\[]\s*(?:必須|任意|필수|선택)\s*[)）】\]]|^\s*(?:必須|任意)\s*|\s*(?:必須|任意)\s*$|\s(?:필수|선택)\s*$|[＊*※✱]|\(required\)|\(optional\)/gi;
  const digits = text => Number(text.replace(/[０-９]/g, digit => String.fromCharCode(digit.charCodeAt(0) - 0xFEE0)).replace(/[,，]/g, ""));
  // Which date layout a birth-date box expects: the placeholder or label usually shows it (YYYY-MM-DD, YYYYMMDD ...).
  function birthFormat(node, label) {
    if (node.type === "date") return "iso";
    const hint = (label + " " + (node.placeholder || "")).toLowerCase();
    if (/yyyymmdd|\d{8}|8\s*자리|8桁/.test(hint)) return "compact";
    if (/yyyy\s*-\s*mm|\d{4}-\d{1,2}-\d{1,2}/.test(hint)) return "iso";
    if (/yyyy\s*\/\s*mm|\d{4}\/\d{1,2}\/\d{1,2}/.test(hint)) return "slash";
    if (/yyyy\s*\.\s*mm|\d{4}\.\s*\d{1,2}\.\s*\d{1,2}/.test(hint)) return "dot";
    return /[぀-ヿ]|生年月日|誕生日/.test(label) ? "slash" : "dot";
  }
  const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
  // Rich-text editors (ProseMirror, Quill, Draft …) are contenteditable boxes, not inputs.
  const isEditor = node => !(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement);
  const valueOf = node => isEditor(node) ? (node.innerText || "").replace(/\n+$/, "") : node.value;
  const squash = text => (text || "").replace(/\s+/g, " ").trim();
  // Text right before the field (or before the box that wraps only this field): many forms use a <div> or <p>
  // as the field's caption instead of a <label>. Stop at another field so its caption is never borrowed.
  function nearbyText(node) {
    let current = node;
    for (let depth = 0; depth < 4 && current?.parentElement; depth += 1) {
      let sibling = current.previousElementSibling;
      for (let hops = 0; sibling && hops < 3; hops += 1, sibling = sibling.previousElementSibling) {
        if (sibling.matches(FIELD) || sibling.querySelector(FIELD)) return "";
        const text = squash(sibling.innerText);
        if (text) return text.length <= 120 ? text : "";
      }
      const parent = current.parentElement;
      if (parent.matches("form, fieldset, body") || parent.querySelectorAll(FIELD).length > 1) break;
      current = parent;
    }
    return "";
  }
  // name="user_email", id="applicantPhone" … as a last resort, turned into words the rules know.
  const tokenWords = [[/\b(?:first|given)\s*name\b/, "first name"], [/\b(?:last|family|sur)\s*name\b/, "last name"],
    [/\be ?mail\b/, "email"], [/\b(?:phone|mobile|tel|cell ?phone|hp)\b/, "phone"], [/\b(?:birth|dob)\b/, "date of birth"],
    [/\b(?:zip|post(?:al)? ?code)\b/, "postal code"], [/\baddress\b/, "address"], [/\blinkedin\b/, "linkedin"], [/\bgithub\b/, "github"],
    [/\b(?:portfolio|website|homepage)\b/, "portfolio"], [/\b(?:school|university|college)\b/, "school"], [/\bmajor\b/, "major"],
    [/\b(?:company|employer)\b/, "company"], [/\b(?:full ?)?name\b/, "name"]];
  function tokenLabel(value) {
    const words = (value || "").replace(/\d+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.\[\]]+/g, " ").toLowerCase();
    return tokenWords.find(([pattern]) => pattern.test(words))?.[1] || "";
  }
  function candidatesOf(node) {
    const root = node.getRootNode();
    const byId = id => (root.getElementById ? root.getElementById(id) : null) || document.getElementById(id);
    const described = (node.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => byId(id)?.textContent || "").join(" ");
    // Many hiring sites lay out forms as tables or definition lists without <label> elements.
    const header = node.closest("tr")?.querySelector("th")?.innerText;
    const term = node.closest("dd")?.previousElementSibling;
    // Workday names its inputs with data-automation-id such as "legalNameSection_firstName".
    const automation = (node.getAttribute("data-automation-id") || "").split("_").pop().replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    const placeholder = node.placeholder || node.getAttribute("aria-placeholder") || node.getAttribute("data-placeholder");
    return [node.getAttribute("aria-label"), described, node.labels?.[0]?.innerText, header, term?.tagName === "DT" ? term.innerText : "",
      nearbyText(node), placeholder, node.title, automation, tokenLabel(node.getAttribute("name")), tokenLabel(node.id)]
      .map(text => squash(text).slice(0, 160)).filter(Boolean);
  }
  const fields = [];
  const selector = 'textarea, input:not([type]), input[type="text"], input[type="url"], input[type="email"], input[type="tel"], input[type="date"], ' +
    '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
  // Some application forms are built from web components; read their open shadow roots too.
  function collect(root, found) {
    for (const node of root.querySelectorAll(selector)) {
      if (isEditor(node) && node.parentElement?.closest('[contenteditable]:not([contenteditable="false"])')) continue;
      found.push(node);
    }
    for (const host of root.querySelectorAll("*")) if (host.shadowRoot) collect(host.shadowRoot, found);
    return found;
  }
  const nodes = collect(document, []);
  for (const node of nodes) {
    if (node.matches(":disabled, [readonly]") || node.closest('[hidden], [inert], [aria-hidden="true"]') || !node.getClientRects().length || getComputedStyle(node).visibility !== "visible") continue;
    if (node.form?.querySelector('input[type="password"]') || /(?:password|one-time-code|cc-)/i.test(node.autocomplete || "")) continue;
    const strip = text => text.replace(limitPattern, " ").replace(englishLimit, " ").replace(englishMinimum, " ").replace(required, " ").replace(/\s+/g, " ").replace(/[:：]\s*$/, "").trim();
    const candidates = candidatesOf(node);
    const named = candidates.find(text => rules.some(([, pattern]) => pattern.test(strip(text))));
    const label = named || candidates[0] || "";
    const limits = [...label.matchAll(limitPattern)].map(match => digits(match[1])).filter(value => value > 0);
    const english = [...label.matchAll(englishLimit)];
    limits.push(...english.filter(match => /^c/i.test(match[2])).map(match => digits(match[1])).filter(value => value > 0));
    const wordLimits = english.filter(match => /^w/i.test(match[2])).map(match => digits(match[1])).filter(value => value > 0);
    const clean = strip(label);
    const identified = rules.find(([, pattern]) => pattern.test(clean))?.[0];
    // Open-ended application questions need the applicant to choose a relevant résumé entry.
    const essayQuestion = (node instanceof HTMLTextAreaElement || isEditor(node)) &&
      /직무|협업|협력|리더십|도전|기여|역량|갈등|경험|실패|자기\s*소개|describe a (?:time|project|situation)|tell us about|share an example|cover letter|teamwork|collaborat|leadership|conflict|経験|挑戦|困難|苦労|チーム|協力|協働|リーダー|強み|弱み|貢献|失敗|乗り越え|学んだ|工夫|エピソード|取り組/i.test(clean);
    const kind = identified || (essayQuestion ? "choose" : null);
    if (!kind) continue;
    // A date input can only hold a birth date; other date pickers are left alone.
    if (node.type === "date" && kind !== "birthDate") continue;
    const stated = limits.length ? Math.max(...limits) : -1;
    const max = node.maxLength >= 0 ? (stated > 0 ? Math.min(node.maxLength, stated) : node.maxLength) : stated;
    const format = kind === "birthDate" ? birthFormat(node, label) : undefined;
    const maxWords = wordLimits.length ? Math.max(...wordLimits) : undefined;
    fields.push({node, kind, label, key: JSON.stringify([kind, label, node.id, node.name]), max, maxWords, format});
  }
  const seen = new Set(), duplicates = new Set();
  for (const field of fields) {
    if (seen.has(field.key)) duplicates.add(field.key);
    seen.add(field.key);
  }
  const unique = fields.filter(field => !duplicates.has(field.key));
  if (request.op === "read") {
    // The form's language decides the default writing language in Intro. Labels are a better signal than <html lang>.
    const words = unique.map(field => field.label).join(" ");
    const declared = (document.documentElement.lang || "").toLowerCase();
    const lang = /[가-힣]/.test(words) ? "ko" : /[぀-ヿ一-鿿]/.test(words) ? "ja" :
      /[A-Za-z]{3}/.test(words) ? "en" : declared.startsWith("ja") ? "ja" : declared.startsWith("ko") ? "ko" : declared.startsWith("en") ? "en" : "";
    return {
      host: location.host, lang,
      fields: unique.map(({node, kind, key, label, max, maxWords, format}) => ({kind, key, label, max, value:valueOf(node),
        ...(maxWords ? {maxWords} : {}), ...(format ? {format} : {})})),
    };
  }
  if (request.op !== "apply") throw new Error("지원하지 않는 요청입니다.");
  const applied = [], skipped = [];
  for (const change of request.changes) {
    const field = unique.find(f => f.key === change.key);
    const words = change.after?.trim() ? change.after.trim().split(/\s+/u).length : 0;
    if (!field || valueOf(field.node) !== change.before || !change.after?.trim() || (field.max >= 0 && change.after.length > field.max) ||
        (field.maxWords && words > field.maxWords)) {
      skipped.push(change.key);
      continue;
    }
    const node = field.node;
    if (!node.isConnected || node.matches(":disabled, [readonly]")) { skipped.push(change.key); continue; }
    if (isEditor(node)) {
      writeEditor(node, change.after);
      const same = text => text.replace(/\s*\n\s*/g, "\n").trim();
      (same(valueOf(node)) === same(change.after) ? applied : skipped).push(change.key);
      continue;
    }
    const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(node, change.after);
    node.dispatchEvent(new Event("input", {bubbles:true}));
    node.dispatchEvent(new Event("change", {bubbles:true}));
    (node.value === change.after ? applied : skipped).push(change.key);
  }
  return {applied, skipped};

  // Editors keep their own document model, so type the text in the way a person would (insertText per line,
  // insertParagraph between lines). If the editor ignores that, fall back to setting the text directly.
  function writeEditor(node, text) {
    const doc = node.ownerDocument;
    node.focus();
    const range = doc.createRange();
    range.selectNodeContents(node);
    const selection = (node.getRootNode().getSelection?.() || doc.getSelection());
    selection.removeAllRanges();
    selection.addRange(range);
    let typed = true;
    text.split("\n").forEach((line, index) => {
      if (index) typed = doc.execCommand("insertParagraph") && typed;
      if (line) typed = doc.execCommand("insertText", false, line) && typed;
    });
    if (!typed || !valueOf(node).trim()) {
      node.innerText = text;
      node.dispatchEvent(new InputEvent("input", {bubbles:true, inputType:"insertText", data:text}));
    }
  }
}
