import type { Posting } from "./mock-data.ts";
export type PostingStatus = Posting["status"];
export const STATUS_LABEL: Record<PostingStatus, string> = { draft: "작성 중", ready: "제출 준비", submitted: "제출 완료", passed: "서류 합격" };
// 버튼 이름은 눌렀을 때 할 일로: 쓰는 중이면 이어 쓰기, 다 썼으면 검토, 낸 뒤에는 보기만
export const ACTION_LABEL: Record<PostingStatus, string> = { draft: "이어 쓰기", ready: "검토하기", submitted: "답변 보기", passed: "답변 보기" };
/** 마감이 가까운 순서. 원본 배열은 바꾸지 않는다. */
export function sortByDeadline<T extends { dday: number }>(list: readonly T[]): T[] { return [...list].sort((a, b) => a.dday - b.dday); }
/** 행의 작업 버튼. 마감 3일 이내이고 아직 내지 않은 지원서만 강조한다. */
export function postingAction(p: Pick<Posting, "company" | "status" | "dday">) {
  const label = ACTION_LABEL[p.status];
  return { label, ariaLabel: `${p.company} 지원서 ${label}`, primary: p.dday <= 3 && (p.status === "draft" || p.status === "ready") };
}
/** "12월 2일 (수) 18:00" → "12월 2일" */
export function shortDeadline(deadline: string) { return deadline.split(" ").slice(0, 2).join(" "); }
