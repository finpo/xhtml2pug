// 對外的錯誤型別（AI_NATIVE_SPEC.md §3 的 ConvertError、Position；介面 OUT-3）。
// vue parser 的錯誤一律轉成 ConvertError：仍是 SyntaxError（與 5.3.7 的 instanceof 相容），
// code、loc 與 @vue/compiler-dom 相同。訊息由 errorMessages[code] 自己組，不受 production
// build 影響（REIMAGINED_ARCHITECTURE.md §5）。

/** 原始碼中的位置。line、column 從 1 起算，offset 從 0 起算 */
export interface Position {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

export interface SourceLocation {
  readonly start: Position;
  readonly end: Position;
}

export class ConvertError extends SyntaxError {
  /** @vue/compiler-dom 的 ErrorCodes */
  readonly code: number;
  readonly loc: SourceLocation;

  constructor(
    message: string,
    code: number,
    loc: SourceLocation,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ConvertError";
    this.code = code;
    this.loc = loc;
  }
}

/**
 * scaffold 用：還沒實作的部分一律丟這個錯誤。驗收測試以 `it.fails` 標成 expected-failure，
 * 實作完成後測試會轉為失敗，提醒把 `.fails` 拿掉。Phase 1～4 結束時不應再有任何呼叫。
 * 不從 index.ts 匯出。
 */
export function notImplemented(what: string): never {
  throw new Error(`not implemented: ${what}`);
}
