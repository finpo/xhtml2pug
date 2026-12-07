// 公開選項、預設值與驗證（RULE-033、RULE-035；Checkpoint 1 第 2 項；AI_NATIVE_SPEC.md §3 Options）。
//
// 選項不用「一張表產生型別」：CLI 的語意本來就和 API 不同（tabs / spaces、預設值、--no-encode），
// Options、DEFAULTS、CLI 的 parseArgs 設定各自手寫（REIMAGINED_ARCHITECTURE.md §2）。

export type ParserName = "html" | "vue";

/**
 * convert() 的選項。值是 `undefined` 的鍵當成沒給，用預設值（RULE-035）。
 * 不認得的鍵（例如 5.x 內部的 attrSep、level）一律忽略（Checkpoint 1 第 2 項）。
 */
export interface Options {
  /** 不包 html > body。預設 false */
  bodyLess?: boolean | undefined;
  /** 屬性之間用逗號分隔。預設 true（CLI 預設 false，RULE-020） */
  attrComma?: boolean | undefined;
  /** 文字內容做 HTML entity 編碼。預設 true */
  encode?: boolean | undefined;
  /** 屬性值用雙引號。預設 true（CLI 預設 false，RULE-020） */
  doubleQuotes?: boolean | undefined;
  /** class 全部寫在 class 屬性裡，不用 `.x` 簡寫。預設 false */
  inlineCSS?: boolean | undefined;
  /** 縮排單位。預設兩個空白 */
  symbol?: string | undefined;
  /** "html"（預設）或 "vue"；其他值丟 TypeError（RULE-033） */
  parser?: ParserName | undefined;
  /** class 簡寫放在屬性之後。預設 false */
  classesAtEnd?: boolean | undefined;
  /** 文字節點保留空白與縮排。預設 false */
  preserveWhitespace?: boolean | undefined;
  /** 屬性用 `!=` 輸出，保留原始字串（RULE-016）。預設 false */
  unescapedAttributes?: boolean | undefined;
  /** 跳脫文字、區塊、多行註解裡的 Pug 插值 `#{`、`!{`、`#[`（RULE-028 擴充）。預設 false */
  escapeInterpolation?: boolean | undefined;
}

export type OptionKey = keyof Options;

export type AttrSeparator = ", " | " ";

/** 補齊預設值、通過驗證後的選項，加上衍生的屬性分隔 */
export interface ResolvedOptions {
  readonly bodyLess: boolean;
  readonly attrComma: boolean;
  readonly encode: boolean;
  readonly doubleQuotes: boolean;
  readonly inlineCSS: boolean;
  readonly symbol: string;
  readonly parser: ParserName;
  readonly classesAtEnd: boolean;
  readonly preserveWhitespace: boolean;
  readonly unescapedAttributes: boolean;
  readonly escapeInterpolation: boolean;
  /** attrComma ? ", " : " " */
  readonly attrSep: AttrSeparator;
}

export type PublicDefaults = Omit<ResolvedOptions, "attrSep">;

export const DEFAULTS: Readonly<PublicDefaults> = Object.freeze({
  bodyLess: false,
  attrComma: true,
  encode: true,
  doubleQuotes: true,
  inlineCSS: false,
  symbol: "  ",
  parser: "html",
  classesAtEnd: false,
  preserveWhitespace: false,
  unescapedAttributes: false,
  escapeInterpolation: false,
});

export const BOOLEAN_OPTION_KEYS: readonly OptionKey[] = Object.freeze([
  "bodyLess",
  "attrComma",
  "encode",
  "doubleQuotes",
  "inlineCSS",
  "classesAtEnd",
  "preserveWhitespace",
  "unescapedAttributes",
  "escapeInterpolation",
]);

export const OPTION_KEYS: readonly OptionKey[] = Object.freeze([
  ...BOOLEAN_OPTION_KEYS,
  "symbol",
  "parser",
]);

// ---- 層與層之間的選項（§1）：每一層只拿到自己需要的部分 ----

/** 解析層 */
export interface ParseOptions {
  /** unescapedAttributes 為 false 時解碼屬性值（RULE-016） */
  readonly decodeAttributes: boolean;
}

/** 正規化層 */
export interface NormalizeOptions {
  readonly bodyLess: boolean;
  readonly preserveWhitespace: boolean;
}

/** 輸出層。刻意不含 parser：輸出不依 parser 分支（§5） */
export interface EmitOptions {
  readonly attrSep: AttrSeparator;
  readonly encode: boolean;
  readonly doubleQuotes: boolean;
  readonly inlineCSS: boolean;
  readonly symbol: string;
  readonly classesAtEnd: boolean;
  readonly unescapedAttributes: boolean;
  readonly escapeInterpolation: boolean;
}

/**
 * 驗證並補齊預設值。
 * - `undefined` / `null` 當成沒給選項。
 * - 只讀 OPTION_KEYS 裡、物件自己的屬性（不讀原型鏈，也不讀不認得的鍵）。
 * - 布林選項照 5.3.7 用真假值判斷，不另外檢查型別（規格沒有列為修正項目）。
 * - parser 不是 "html" / "vue"、symbol 不是字串時丟 TypeError（RULE-033；§3 OptionError）。
 */
export function resolveOptions(options?: Options | null): ResolvedOptions {
  if (options === undefined || options === null) {
    return withDerived(DEFAULTS);
  }
  if (typeof options !== "object") {
    throw new TypeError(
      `options must be an object (got ${describeValue(options)})`,
    );
  }

  // 執行期可能收到任何值（JS 呼叫端），讀出來一律當 unknown 再驗證
  const read = (key: OptionKey): unknown =>
    Object.hasOwn(options, key) ? options[key] : undefined;

  const pickBoolean = (key: Exclude<OptionKey, "symbol" | "parser">) => {
    const value = read(key);
    return value === undefined ? DEFAULTS[key] : Boolean(value);
  };

  // 只有 undefined 當成沒給；null 等其他值都要通過驗證
  const symbolValue = read("symbol");
  const symbol = symbolValue === undefined ? DEFAULTS.symbol : symbolValue;
  if (typeof symbol !== "string") {
    throw new TypeError(
      `symbol must be a string (got ${describeValue(symbol)})`,
    );
  }

  const parserValue = read("parser");
  const parser = parserValue === undefined ? DEFAULTS.parser : parserValue;
  if (parser !== "html" && parser !== "vue") {
    throw new TypeError(
      `parser must be "html" or "vue" (got ${describeValue(parser)})`,
    );
  }

  return withDerived({
    bodyLess: pickBoolean("bodyLess"),
    attrComma: pickBoolean("attrComma"),
    encode: pickBoolean("encode"),
    doubleQuotes: pickBoolean("doubleQuotes"),
    inlineCSS: pickBoolean("inlineCSS"),
    symbol,
    parser,
    classesAtEnd: pickBoolean("classesAtEnd"),
    preserveWhitespace: pickBoolean("preserveWhitespace"),
    unescapedAttributes: pickBoolean("unescapedAttributes"),
    escapeInterpolation: pickBoolean("escapeInterpolation"),
  });
}

export function parseOptionsOf(options: ResolvedOptions): ParseOptions {
  return { decodeAttributes: !options.unescapedAttributes };
}

export function normalizeOptionsOf(options: ResolvedOptions): NormalizeOptions {
  return {
    bodyLess: options.bodyLess,
    preserveWhitespace: options.preserveWhitespace,
  };
}

export function emitOptionsOf(options: ResolvedOptions): EmitOptions {
  return {
    attrSep: options.attrSep,
    encode: options.encode,
    doubleQuotes: options.doubleQuotes,
    inlineCSS: options.inlineCSS,
    symbol: options.symbol,
    classesAtEnd: options.classesAtEnd,
    unescapedAttributes: options.unescapedAttributes,
    escapeInterpolation: options.escapeInterpolation,
  };
}

function withDerived(options: PublicDefaults): ResolvedOptions {
  const resolved: ResolvedOptions = {
    ...options,
    attrSep: options.attrComma ? ", " : " ",
  };
  return Object.freeze(resolved);
}

function describeValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "object" && value !== null) return "object";
  return String(value);
}
