// 與 5.3.7 的差異分類（REIMAGINED_ARCHITECTURE.md §4.4 第 5 點、§8）。
//
// - Phase 1～3：與 5.3.7 逐案相同，這個清單必須是空的。唯一例外是 SEC-010（5.3.7 丟例外，
//   沒有輸出可以比），由 parity.ts 直接處理。
// - Phase 4：每一項刻意修正（F1～F8）一個 commit，並在這裡註冊一個分類函式。比對時出現任何
//   分類不了的差異，測試就失敗。差異以「修正項目」為單位列進 APPROVED_DIFFERENCES.md。

export interface ParityCase {
  readonly html: string;
  readonly options: Readonly<Record<string, unknown>>;
  /** 5.3.7 的輸出；丟錯時是 "<錯誤類別>: <訊息>" */
  readonly expected: string;
  /** 6.0 的輸出；丟錯時是 "<錯誤類別>: <訊息>" */
  readonly actual: string;
}

export interface ApprovedDifference {
  /** 修正項目，例如 "F1"（#99 pre / textarea / listing、NBSP） */
  readonly id: string;
  readonly description: string;
  /** 這個差異是否完全由這項修正造成 */
  readonly classify: (parityCase: ParityCase) => boolean;
}

export const APPROVED_DIFFERENCES: readonly ApprovedDifference[] = [];

/** 回傳能解釋這個差異的修正項目；沒有任何一項能解釋時是 undefined */
export function classifyDifference(parityCase: ParityCase): string | undefined {
  return APPROVED_DIFFERENCES.find((d) => d.classify(parityCase))?.id;
}
