import type { LimitBasis, LimitStatus } from "@/lib/text-rules";

export type AnswerTone = "empty" | "over" | "ok";

/** 분량 단위: 바이트 제한이면 "바이트", 단어 수 제한이면 " 단어", 글자 제한이면 "자". */
export function limitUnit(basis: LimitBasis = "with_spaces") {
  return basis === "bytes" ? "바이트" : basis === "words" ? " 단어" : "자";
}

/**
 * 문항 하나의 분량 상태를 짧은 글로 만든다.
 * 지원 현황의 지원서 목록과 작성실의 문항 목록이 같은 표현을 쓰도록 한곳에 둔다.
 */
export function answerProgress(
  status: Pick<LimitStatus, "used" | "max" | "remaining" | "over">,
  basis?: LimitBasis,
): { label: string; tone: AnswerTone } {
  const unit = limitUnit(basis);
  if (status.used === 0) return { label: "아직 비어 있어요", tone: "empty" };
  if (status.over) return { label: `${Math.abs(status.remaining).toLocaleString("ko-KR")}${unit} 초과`, tone: "over" };
  return {
    label: `${status.used.toLocaleString("ko-KR")} / ${status.max.toLocaleString("ko-KR")}${unit}`,
    tone: "ok",
  };
}
