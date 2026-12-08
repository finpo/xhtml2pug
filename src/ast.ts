// 中立 AST（RULE-042；REIMAGINED_ARCHITECTURE.md §1、§6.1）。
//
// - html、vue 兩種 parser 都產生 Document；正規化把它轉成 NormalizedDocument；輸出層只讀
//   NormalizedDocument。兩組型別分開，讓 tsc 擋住「輸出層讀到還沒正規化的節點」。
// - 每一層都不修改輸入：所有欄位都是 readonly，節點沒變時沿用原物件（§9、§10）。
// - 不是對外介面，不從 index.ts 匯出。

/** 屬性。`value` 不存在表示沒有值（`<input disabled>`）；空字串是有值（`title=""`） */
export interface Attribute {
  readonly name: string;
  readonly value?: string;
}

export type RawTextName = "script" | "style";

export interface Element {
  readonly kind: "element";
  readonly name: string;
  readonly attrs: readonly Attribute[];
  readonly children: readonly Node[];
}

export interface Text {
  readonly kind: "text";
  /** 原文；html parser 不解碼 entity（RULE-030） */
  readonly value: string;
}

export interface Comment {
  readonly kind: "comment";
  readonly value: string;
}

/** 輸出一律是 `doctype html`（RULE-026）；attrs 只為保留原文，不影響輸出 */
export interface Doctype {
  readonly kind: "doctype";
  readonly attrs: readonly Attribute[];
}

/** script、style 的原樣內容（RULE-024、RULE-030） */
export interface RawText {
  readonly kind: "raw";
  readonly name: RawTextName;
  readonly attrs: readonly Attribute[];
  readonly value: string;
}

export type Node = Element | Text | Comment | Doctype | RawText;
export type NodeKind = Node["kind"];

export interface Document {
  readonly children: readonly Node[];
  /** html parser 是 true（重複屬性不分大小寫比對，RULE-011），vue parser 是 false */
  readonly attrNamesCaseInsensitive: boolean;
  /**
   * 元素裡的文字逐行 trim（5.3.7 的 vue 路徑，legacy compile-ast.ts:186-193）。要在包上
   * html > body 之後才知道哪些文字是元素的子節點，所以由正規化層執行，parser 只標記。
   */
  readonly trimTextLines: boolean;
  /**
   * parser 已經依自己的規則處理過只有空白的文字節點（vue：condense 移除含換行的、只有空格的縮成
   * 一個）。這時留下來的空白節點都會顯示，正規化層一律輸出成 `| `（F2 #98）；html parser 是 false，
   * 由 normalize/display.ts 的分類表判斷
   */
  readonly whitespaceCondensed: boolean;
}

// ---- 正規化之後（§6.1） ----

/**
 * - `pre`：在 pre / textarea / listing 裡，原樣輸出（#99，F1）
 * - `preserve`：preserveWhitespace 開啟時
 * - `collapse`：其他情況
 */
export type WhitespaceMode = "collapse" | "pre" | "preserve";

export interface NormalizedText {
  readonly kind: "text";
  readonly ws: WhitespaceMode;
  /** 接在父元素的標籤同一行（RULE-041），由 normalize/whitespace.ts 決定；這時輸出 value */
  readonly sameLine: boolean;
  /** sameLine 時接在標籤後面的原文（不 trim，RULE-041） */
  readonly value: string;
  /** sameLine 以外：每一行 `| ` 後面的內容，已依 ws 決定好 trim 與去掉頭尾的空白行（RULE-027） */
  readonly lines: readonly string[];
  /**
   * 5.3.7 的行為：元素的第一段文字含換行、但整段都是空白（例如 `<p> 
 </p>`）時，標籤行後面
   * 多一個空行。lines 是空的時候才有意義
   */
  readonly emptyLine: boolean;
}

export interface NormalizedRawText {
  readonly kind: "raw";
  readonly name: RawTextName;
  readonly attrs: readonly Attribute[];
  /** 已去掉共同縮排的行（RULE-024 的 6.0 處置，F3） */
  readonly lines: readonly string[];
}

export interface NormalizedElement {
  readonly kind: "element";
  readonly name: string;
  readonly attrs: readonly Attribute[];
  readonly children: readonly NormalizedNode[];
}

export type NormalizedNode =
  NormalizedElement | NormalizedText | Comment | Doctype | NormalizedRawText;

export interface NormalizedDocument {
  /** 前導區（RULE-021）之後接 html 元素；bodyLess 時就是原本的節點 */
  readonly children: readonly NormalizedNode[];
  readonly attrNamesCaseInsensitive: boolean;
}
