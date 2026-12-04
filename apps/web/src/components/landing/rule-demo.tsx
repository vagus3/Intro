"use client";

import { Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";

import { ManuscriptMeter } from "@/components/manuscript-meter";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { count, evaluate, type CountRule, type Limit } from "@/lib/text-rules/count";

const INITIAL =
  "저는 작은 불편도 그냥 넘기지 못합니다.\n동아리 행사 신청 시스템을 직접 만들어 확정까지 3일 걸리던 일을 당일로 줄였습니다.\n작은 개선을 끝까지 밀어붙이는 개발자가 되겠습니다.";

const RULES: { name: string; rule: CountRule; limit: Limit }[] = [
  { name: "줄바꿈 1자", rule: { newline: "lf" }, limit: { max: 100, basis: "with_spaces" } },
  { name: "줄바꿈 2자", rule: { newline: "crlf" }, limit: { max: 100, basis: "with_spaces" } },
  { name: "한글 2바이트", rule: { newline: "crlf", encoding: "cp949" }, limit: { max: 200, basis: "bytes" } },
];

export function RuleDemo() {
  const [text, setText] = useState(INITIAL);
  const [confirmRestore, setConfirmRestore] = useState(false);
  return (
    <div className="rule-lab">
      <div className="lab-heading">
        <label htmlFor="demo-text"><Pencil size={16} aria-hidden="true" />예문 편집</label>
        <button type="button" onClick={() => setConfirmRestore(true)} disabled={text === INITIAL}>
          <RotateCcw size={15} aria-hidden="true" />예문 복원
        </button>
      </div>
      <textarea id="demo-text" rows={4} value={text} placeholder="비교할 문장을 입력하세요."
        onChange={(event) => setText(event.target.value)} />
      <ul className="lab-readouts" aria-label="규칙별 분량">
        {RULES.map(({ name, rule, limit }) => {
          const counts = count(text, rule);
          const { used, remaining, over } = evaluate(counts, limit);
          const unit = limit.basis === "bytes" ? "바이트" : "자";
          return (
            <li key={name} data-over={over}>
              <span className="rule-name">{name}</span>
              <p><strong>{used.toLocaleString("ko-KR")}</strong><small> / {limit.max}{unit}</small></p>
              <ManuscriptMeter used={used} max={limit.max} basis={limit.basis} perCell={limit.max / 10}
                columns={10} cellSize={7} showLegend={false} />
              <span className="rule-status">{counts.approximate && "약 "}{Math.abs(remaining).toLocaleString("ko-KR")}{unit} {over ? "초과" : "남음"}</span>
            </li>
          );
        })}
      </ul>
      {confirmRestore && <ConfirmationDialog title="예문을 복원할까요?"
        description="편집한 문장이 처음 예문으로 바뀌어요." confirmLabel="예문 복원"
        fallbackFocusId="demo-text" onConfirm={()=>setText(INITIAL)} onDismiss={()=>setConfirmRestore(false)}/>}
    </div>
  );
}
