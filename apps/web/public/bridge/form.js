// Runs in the selected form's document. The extension and the two sample forms use the same adapter.
function accessIntroForm(request) {
  const rules = [
    ["body", /^(?:자기\s*소개(?:서)?(?:\s*(?:본문|내용))?|본인\s*소개|personal statement|cover letter|about (?:me|yourself))$|(?:본인|자신|자기 자신)(?:을|에 대해)\s*(?:간략히 |간단히 |자유롭게 )?소개|간단한 자기소개|자기소개를\s*(?:작성|부탁)|tell us about yourself/i],
    ["name", /^(성명|이름|지원자명|성명\(한글\)|full name|applicant name)$/i],
    ["email", /^(이메일(?: 주소)?|전자우편|e-?mail(?: address)?)$/i],
    ["phone", /^(연락처|전화번호|휴대폰(?: 번호)?|휴대전화(?:번호)?|phone(?: number)?|mobile)$/i],
    ["portfolio", /^(포트폴리오(?: (?:링크|주소|url))?|프로젝트 (?:링크|url)|portfolio(?: (?:link|url))?|project url)$/i],
    ["period", /^(활동 기간|근무 기간|프로젝트 기간|employment period)$/i],
    ["project", /^(프로젝트명|프로젝트 이름|project name)$/i],
    ["major", /^(전공|전공명|major)$/i],
    ["school", /^(학교|학교명|대학명|최종학교|school|university)$/i],
    ["company", /^(회사명|근무처|직장명|company name|employer)$/i],
    ["role", /^(직무|담당 직무|직책|job title|position)$/i],
    ["motivation", /지원\s*동기|지원(?:한|하신|하게\s*된)\s*(?:이유|계기)|입사\s*후\s*(?:목표|포부)|motivation|why (?:do you want to (?:work|join)|are you interested)/i],
    ["experience", /프로젝트(?:를 수행한|에서의|를 진행한)?\s*경험|직무\s*경험|문제\s*해결\s*경험|경력\s*기술|경험\s*기술|work experience|project experience/i],
    ["result", /주요\s*성과|업무\s*성과|프로젝트\s*성과|achievements?/i],
    ["action", /담당\s*업무|수행\s*업무|수행\s*내용|주요\s*업무|responsibilit/i],
  ];
  const fields = [];
  const nodes = document.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="url"], input[type="email"], input[type="tel"]');
  for (const node of nodes) {
    if (node.matches(":disabled, [readonly]") || node.closest('[hidden], [inert], [aria-hidden="true"]') || !node.getClientRects().length || getComputedStyle(node).visibility !== "visible") continue;
    if (node.form?.querySelector('input[type="password"]') || /(?:password|one-time-code|cc-)/i.test(node.autocomplete || "")) continue;
    const described = (node.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => document.getElementById(id)?.textContent || "").join(" ").trim();
    const label = (node.getAttribute("aria-label") || described || node.labels?.[0]?.innerText || node.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 160);
    const clean = label.replace(/[＊*]/g, "").replace(/\s*\(?(?:공백 포함\s*)?[\d,]+\s*자(?:\s*이내)?\)?\s*$/, "").trim();
    const identified = rules.find(([, pattern]) => pattern.test(clean))?.[0];
    // Open-ended application questions need the applicant to choose a relevant résumé entry.
    const essayQuestion = node instanceof HTMLTextAreaElement &&
      /직무|협업|협력|리더십|도전|기여|역량|갈등|경험|실패|자기\s*소개|describe a time|tell us about|cover letter|teamwork|collaborat|leadership|conflict/i.test(clean);
    const kind = identified || (essayQuestion ? "choose" : null);
    if (!kind) continue;
    fields.push({node, kind, label, key: JSON.stringify([kind, label, node.id, node.name]), max: node.maxLength});
  }
  const seen = new Set(), duplicates = new Set();
  for (const field of fields) {
    if (seen.has(field.key)) duplicates.add(field.key);
    seen.add(field.key);
  }
  const unique = fields.filter(field => !duplicates.has(field.key));
  if (request.op === "read") return {
    host: location.host,
    fields: unique.map(({node, kind, key, label, max}) => ({kind, key, label, max, value:node.value})),
  };
  if (request.op !== "apply") throw new Error("지원하지 않는 요청입니다.");
  const applied = [], skipped = [];
  for (const change of request.changes) {
    const field = unique.find(f => f.key === change.key);
    if (!field || field.node.value !== change.before || !change.after?.trim() || (field.max >= 0 && change.after.length > field.max)) {
      skipped.push(change.key);
      continue;
    }
    const node = field.node;
    if (!node.isConnected || node.matches(":disabled, [readonly]")) { skipped.push(change.key); continue; }
    const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(node, change.after);
    node.dispatchEvent(new Event("input", {bubbles:true}));
    node.dispatchEvent(new Event("change", {bubbles:true}));
    (node.value === change.after ? applied : skipped).push(change.key);
  }
  return {applied, skipped};
}
