/**
 * 글자수 엔진 선택.
 *
 * 기본은 TS 폴백(count.ts). `enableWasm()`을 호출하면 public/wasm/textrules/에 빌드된
 * Rust WASM 모듈을 불러와 교체합니다(빌드: `npm run build:wasm`, 루트 README 참고).
 * CSP에 'wasm-unsafe-eval'이 있어야 WebAssembly를 컴파일할 수 있습니다(next.config.ts).
 */
import { count as tsCount, evaluate, type CountRule, type Counts, type Limit } from "./count";

export * from "./count";

export type EngineName = "ts" | "wasm";

export interface Engine {
  name: EngineName;
  count: (text: string, rule?: CountRule) => Counts;
}

const tsEngine: Engine = { name: "ts", count: tsCount };
let current: Engine = tsEngine;

export function getEngine(): Engine {
  return current;
}

interface WasmModule {
  default: (init: { module_or_path: string }) => Promise<unknown>;
  count: (text: string, rule?: CountRule) => Omit<Counts, "approximate">;
}

export async function enableWasm(base = "/wasm/textrules"): Promise<Engine> {
  try {
    const url = `${base}/textrules_wasm.js`;
    const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as WasmModule;
    await mod.default({ module_or_path: `${base}/textrules_wasm_bg.wasm` });
    current = {
      name: "wasm",
      count: (text, rule) => ({ ...mod.count(text, rule), approximate: false }),
    };
  } catch {
    current = tsEngine; // 아직 빌드하지 않았거나 CSP가 막는 경우
  }
  return current;
}

/** 현재 엔진으로 글자수를 세고, 제한이 있으면 상태까지 계산합니다. */
export function measure(text: string, rule: CountRule, limit?: Limit) {
  const counts = current.count(text, rule);
  // 이전에 빌드한 WASM에는 단어 수가 없을 수 있다. 그때는 TS로 센다.
  if (typeof counts.words !== "number") counts.words = tsEngine.count(text, rule).words;
  return { counts, status: limit ? evaluate(counts, limit) : null };
}
