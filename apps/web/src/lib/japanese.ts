/**
 * 일본어 표기 도우미: 한국어 이름 → 가타카나 읽기 제안, 성·이름 나누기, 히라가나 바꾸기.
 * 모두 이 기기에서만 계산하고 서버로 보내지 않는다. 일본어판 이력서 데이터는 translated.ts에 있다.
 */
// ---------------------------------------------------------------------------
// 한국어 이름 → 가타카나 읽기 제안
// ---------------------------------------------------------------------------
const twoSyllableSurnames = ["남궁", "황보", "제갈", "사공", "선우", "서문", "독고", "동방"];

/** 성과 이름을 나눈다. 띄어 쓴 이름은 그대로, 붙여 쓴 한글 이름은 성(1~2음절)을 떼어 낸다. */
export function splitName(name: string): [string, string] {
  const value = name.trim();
  const parts = value.split(/[\s　・·]+/).filter(Boolean);
  if (parts.length > 1) return [parts[0], parts.slice(1).join(" ")];
  if (!/^[가-힣]{2,}$/.test(value)) return [value, ""];
  const surname = twoSyllableSurnames.find(prefix => value.startsWith(prefix) && value.length > 2) ?? value[0];
  return [surname, value.slice(surname.length)];
}

type Row = readonly [string, string, string, string, string];
const rows: Record<string, Row> = {
  "": ["ア", "イ", "ウ", "エ", "オ"], k: ["カ", "キ", "ク", "ケ", "コ"], g: ["ガ", "ギ", "グ", "ゲ", "ゴ"],
  n: ["ナ", "ニ", "ヌ", "ネ", "ノ"], t: ["タ", "ティ", "トゥ", "テ", "ト"], d: ["ダ", "ディ", "ドゥ", "デ", "ド"],
  r: ["ラ", "リ", "ル", "レ", "ロ"], m: ["マ", "ミ", "ム", "メ", "モ"], p: ["パ", "ピ", "プ", "ペ", "ポ"],
  b: ["バ", "ビ", "ブ", "ベ", "ボ"], s: ["サ", "シ", "ス", "セ", "ソ"], ch: ["チャ", "チ", "チュ", "チェ", "チョ"],
  j: ["ジャ", "ジ", "ジュ", "ジェ", "ジョ"], h: ["ハ", "ヒ", "フ", "ヘ", "ホ"],
};
// 초성 19자: [무성 행, 유성 행(모음·울림소리 받침 뒤), 된소리 여부]
const initials: readonly [string, string, boolean][] = [
  ["k", "g", false], ["k", "k", true], ["n", "n", false], ["t", "d", false], ["t", "t", true], ["r", "r", false],
  ["m", "m", false], ["p", "b", false], ["p", "p", true], ["s", "s", false], ["s", "s", true], ["", "", false],
  ["ch", "j", false], ["ch", "ch", true], ["ch", "ch", false], ["k", "k", false], ["t", "t", false], ["p", "p", false], ["h", "h", false],
];
// 중성 21자: [반모음(y·w·없음), 모음 위치(a i u e o)]
const medials: readonly ["" | "y" | "w", number][] = [
  ["", 0], ["", 3], ["y", 0], ["y", 3], ["", 4], ["", 3], ["y", 4], ["y", 3], ["", 4], ["w", 0], ["w", 3],
  ["w", 3], ["y", 4], ["", 2], ["w", 4], ["w", 3], ["w", 1], ["y", 2], ["", 2], ["", 1], ["", 1],
];
// 종성 28자의 받침 소리와, 다음 음절 초성 ㅇ으로 넘어갈 때(연음)의 초성 번호
const finals: readonly [string, number][] = [
  ["", -1], ["ク", 0], ["ク", 1], ["ク", -1], ["ン", 2], ["ン", -1], ["ン", -1], ["ッ", 3], ["ル", 5], ["ク", -1], ["ム", -1],
  ["ル", -1], ["ル", -1], ["ル", -1], ["プ", -1], ["ル", -1], ["ム", 6], ["プ", 7], ["プ", -1], ["ッ", 9], ["ッ", 10],
  ["ン", -1], ["ッ", 12], ["ッ", 14], ["ク", 15], ["ッ", 16], ["プ", 17], ["", -1],
];
const smallVowels = ["ァ", "ィ", "ゥ", "ェ", "ォ"];
const sonorantFinals = new Set(["ン", "ル", "ム"]);

function kana(row: string, glide: "" | "y" | "w", vowel: number) {
  const line = rows[row];
  if (glide === "y") {
    if (row === "") return ["ヤ", "イ", "ユ", "イェ", "ヨ"][vowel];
    if (row === "ch" || row === "j") return line[vowel];
    if (vowel === 3) return line[3];
    const base = row === "s" ? "シ" : line[1];
    return base + (["ャ", "", "ュ", "", "ョ"][vowel] || "");
  }
  if (glide === "w") {
    if (row === "") return ["ワ", "ウィ", "ウ", "ウェ", "ウォ"][vowel];
    if (row === "ch" || row === "j") return line[vowel];
    return line[2] + smallVowels[vowel];
  }
  return line[vowel];
}

/** 한 단어(성 또는 이름)를 가타카나로. previous는 앞 단어 끝소리(유성음화 판단용). */
function transliterateWord(word: string, previous: string): {text:string; end:string} | null {
  const syllables = Array.from(word).map(char => {
    const code = char.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return null;
    return {initial:Math.floor(code / 588), medial:Math.floor((code % 588) / 28), final:code % 28};
  });
  if (!syllables.length || syllables.some(syllable => !syllable)) return null;
  const list = syllables as {initial:number; medial:number; final:number}[];
  // 연음: 받침 뒤에 초성 ㅇ이 오면 받침이 다음 음절의 초성이 된다(연아 → 여나 → ヨナ).
  for (let index = 0; index + 1 < list.length; index++) {
    const moved = finals[list[index].final][1];
    if (list[index + 1].initial === 11 && list[index].final === 27) list[index].final = 0;
    else if (list[index + 1].initial === 11 && moved >= 0) { list[index + 1].initial = moved; list[index].final = 0; }
  }
  let out = "";
  let before = previous;
  list.forEach((syllable, index) => {
    const [plain, voiced, tense] = initials[syllable.initial];
    const voicedContext = before === "vowel" || sonorantFinals.has(before);
    const row = voicedContext ? voiced : plain;
    if (tense && index > 0 && before === "vowel") out += "ッ";
    const [glide, vowel] = medials[syllable.medial];
    // ㅢ는 자음 뒤에서 ㅣ로(희 → ヒ), 단독으로는 ウィ
    out += syllable.medial === 19 && syllable.initial !== 11 ? rows[row][1] : syllable.medial === 19 ? "ウィ" : kana(row, glide, vowel);
    const ending = finals[syllable.final][0];
    out += ending;
    before = ending || "vowel";
  });
  return {text:out, end:before};
}

/** "김지원" → "キム ジウォン". 한글이 아닌 이름은 제안하지 않는다(""). */
export function suggestKana(name: string) {
  const [family, given] = splitName(name);
  if (!family || !/^[가-힣]+$/.test(family + given)) return "";
  const first = transliterateWord(family, "start");
  if (!first) return "";
  if (!given) return first.text;
  const second = transliterateWord(given, first.end);
  return second ? first.text + " " + second.text : "";
}

export function toHiragana(text: string) {
  return text.replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

export function isJapanese(text: string) {
  return /[぀-ヿ]/.test(text);
}
