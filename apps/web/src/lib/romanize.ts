/**
 * 한국어 이름 → 영문 표기 제안(브라우저 안에서만 계산, 서버로 보내지 않는다).
 *
 * 음절마다 국어의 로마자 표기법(RR)으로 옮기고, 받침이 다음 음절 첫소리로 넘어가는 연음만 적용한다.
 * 자음 동화는 적용하지 않는다. 성은 여권에 많이 쓰는 표기(Kim·Lee·Park…)를 우선한다.
 * 어디까지나 제안이라, 여권의 영문 이름과 같은지 사용자가 확인해야 한다.
 */
import { splitName } from "./japanese.ts";

const initials = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const medials = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
];
// 종성 28자: [받침 소리, 다음 초성이 ㅇ일 때 넘어갈 초성 번호(-1: 안 넘어감), 그때 남는 받침 소리]
const finals: readonly [string, number, string][] = [
  ["", -1, ""], ["k", 0, ""], ["k", 1, ""], ["k", 9, "k"], ["n", 2, ""], ["n", 12, "n"], ["n", -1, "n"], ["t", 3, ""],
  ["l", 5, ""], ["k", 0, "l"], ["m", 6, "l"], ["l", 7, "l"], ["l", 9, "l"], ["l", 16, "l"], ["p", 17, "l"], ["l", -1, "l"],
  ["m", 6, ""], ["p", 7, ""], ["p", 9, "p"], ["t", 9, ""], ["t", 10, ""], ["ng", -1, "ng"], ["t", 12, ""], ["t", 14, ""],
  ["k", 15, ""], ["t", 16, ""], ["p", 17, ""], ["t", -1, ""],
];
const silentInitial = 11;

// 여권에 흔히 쓰는 성씨 표기. 없는 성은 로마자 표기법 그대로 쓴다.
const surnames: Record<string, string> = {
  김: "Kim", 이: "Lee", 박: "Park", 최: "Choi", 정: "Jung", 강: "Kang", 조: "Cho", 윤: "Yoon", 장: "Jang", 임: "Lim",
  한: "Han", 오: "Oh", 서: "Seo", 신: "Shin", 권: "Kwon", 황: "Hwang", 안: "Ahn", 송: "Song", 류: "Ryu", 홍: "Hong",
  전: "Jeon", 고: "Ko", 문: "Moon", 양: "Yang", 손: "Son", 배: "Bae", 백: "Baek", 허: "Heo", 유: "Yoo", 남: "Nam",
  심: "Shim", 노: "Noh", 하: "Ha", 곽: "Kwak", 성: "Sung", 차: "Cha", 주: "Joo", 우: "Woo", 민: "Min", 나: "Na", 진: "Jin",
  선우: "Sunwoo", 남궁: "Namgung", 황보: "Hwangbo",
};

type Syllable = {initial: number; medial: number; final: number};

function spell(word: string) {
  const list: Syllable[] = [];
  for (const char of word) {
    const code = char.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return null;
    list.push({initial:Math.floor(code / 588), medial:Math.floor((code % 588) / 28), final:code % 28});
  }
  if (!list.length) return null;
  let out = "";
  list.forEach((syllable, index) => {
    const next = list[index + 1];
    let ending = finals[syllable.final][0];
    // 연음: 받침 뒤에 초성 ㅇ이 오면 받침이 다음 음절의 첫소리가 된다(연아 → yeona).
    if (next && next.initial === silentInitial && syllable.final > 0) {
      const [, move, stay] = finals[syllable.final];
      ending = stay;
      if (move >= 0) next.initial = move;
    }
    out += initials[syllable.initial] + medials[syllable.medial] + ending;
  });
  return out;
}

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** "김지원" → {family:"Kim", given:"Jiwon"}. 한글이 아닌 이름은 제안하지 않는다(null). */
export function romanizeName(name: string): {family: string; given: string} | null {
  const [familyKo, givenKo] = splitName(name);
  const given = givenKo.replace(/\s+/g, "");
  if (!familyKo || !/^[가-힣]+$/.test(familyKo + given)) return null;
  const family = surnames[familyKo] ?? spell(familyKo);
  if (!family) return null;
  if (!given) return {family:capitalize(family), given:""};
  const spelled = spell(given);
  return spelled ? {family:capitalize(family), given:capitalize(spelled)} : null;
}
