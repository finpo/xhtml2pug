// 空白決策（REIMAGINED_ARCHITECTURE.md §6；RULE-010、024、025、027、041）。
//
// 輸出層只照這裡算好的欄位寫格式，不做任何空白決策。
// - CR → LF，CRLF 只算一個換行（RULE-010）。
// - 每個 Text 決定 ws 模式（pre / preserve / collapse）與是否接在標籤同一行（RULE-041）。
// - 只有空白的文字節點的去留（RULE-025）：Phase 1 照 5.3.7；Phase 4 的 F2（#98）在 inline 內容
//   之間留下一個空白（html 依 display.ts 的分類表；vue 依 Vue condense 的結果）。
// - 多行文字的 trim 只去 ASCII 空白，NBSP 是內容；ws: "pre" 原樣保留（RULE-027 的 6.0 處置，F1）。
// - RawText 去掉共同縮排，保留相對縮排（RULE-024 的 6.0 處置，F3）。
//
// Phase 1 的規則全部照 5.3.7 的 compile-ast.ts（行號是 legacy 的位置）：
// - 最上層：只有「換行加上空白或 Tab」的文字，在開頭、doctype 之後、元素或註解之後時丟掉（:226-245）
// - 元素裡：只有「換行加上空白或 Tab」的文字一律丟掉（:179-184）
// - 第一段文字沒有換行時接在標籤同一行、不 trim；有換行時寫成 `|` 行（:194-199）
// - `|` 行：去掉頭尾的空白行，每行 trim（preserveWhitespace 時不 trim，:86-106）
// - script / style：整段 trim 後每行去掉開頭的空白（:38-46）
import type {
  Document,
  Element,
  Node,
  NormalizedDocument,
  NormalizedElement,
  NormalizedNode,
  NormalizedRawText,
  NormalizedText,
  RawText,
  WhitespaceMode,
} from "../ast.ts";
import type { NormalizeOptions } from "../options.ts";

/** ws: "pre" 的元素（#99） */
export const PRE_ELEMENTS: ReadonlySet<string> = new Set([
  "pre",
  "textarea",
  "listing",
]);

/** 只有一個換行加上空白或 Tab 的文字：排版用，不輸出 */
const NEWLINE_ONLY = /^\n[ \t]*$/;

/** CR → LF（Pug 讀檔時就是這樣換，留著的 CR 會讓後面的字變成新的一行 Pug 語法） */
const normalizeNewlines = (value: string): string =>
  value.includes("\r") ? value.replace(/\r\n?/g, "\n") : value;

/**
 * 只去 ASCII 空白（HTML 的空白：TAB、LF、FF、CR、SPACE）。NBSP 這類字元是內容（#99，F1）：
 * 5.3.7 用 String#trim，只有 NBSP 的文字節點整個消失（`<b>a</b>&nbsp;<i>b</i>` 顯示成 ab）
 */
const ASCII_SPACE_EDGES = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;
const trimAscii = (value: string): string =>
  value.replace(ASCII_SPACE_EDGES, "");

/** `|` 行的內容：去掉頭尾的空白行，每行 trim（preserveWhitespace 時不 trim） */
const pipeLines = (value: string, preserve: boolean): string[] => {
  const lines = value.split("\n");
  const last = lines.length - 1;
  const out: string[] = [];
  for (let i = 0; i <= last; i++) {
    const line = lines[i] as string;
    if ((i === 0 || i === last) && trimAscii(line) === "") continue;
    out.push(preserve ? line : trimAscii(line));
  }
  return out;
};

/**
 * pre / textarea / listing 裡的文字原樣輸出（#99，F1）：每一行照寫，頭尾的空白行也留著。
 * Pug 把相鄰的 `|` 行用換行接起來，render 後與原文相同
 */
const preText = (value: string): NormalizedText => ({
  kind: "text",
  ws: "pre",
  sameLine: false,
  value,
  lines: value.split("\n"),
  emptyLine: false,
});

const rawLines = (value: string): string[] =>
  value === ""
    ? []
    : value
        .trim()
        .split("\n")
        .map((line) => line.trimStart());

const rawText = (node: RawText): NormalizedRawText => ({
  kind: "raw",
  name: node.name,
  attrs: node.attrs,
  lines: rawLines(normalizeNewlines(node.value)),
});

type MutableElement = {
  -readonly [K in keyof NormalizedElement]: K extends "children"
    ? NormalizedNode[]
    : NormalizedElement[K];
};

export function normalizeWhitespace(
  doc: Document,
  options: NormalizeOptions,
): NormalizedDocument {
  const preserve = options.preserveWhitespace;
  const ws: WhitespaceMode = preserve ? "preserve" : "collapse";
  const trimTextLines = doc.trimTextLines && !preserve;

  const blockText = (value: string, emptyLine: boolean): NormalizedText => ({
    kind: "text",
    ws,
    sameLine: false,
    value,
    lines: pipeLines(value, preserve),
    emptyLine,
  });

  // 元素的子節點在走到它時才處理（明確的堆疊，深層巢狀不會堆疊溢位）。
  // 第三個值：這個元素本身或祖先是 pre / textarea / listing
  const pending: Array<readonly [Element, MutableElement, boolean]> = [];

  const convert = (node: Node, out: NormalizedNode[], inPre: boolean): void => {
    switch (node.kind) {
      case "text": {
        const value = normalizeNewlines(node.value);
        if (inPre) {
          out.push(preText(value));
          break;
        }
        const text = blockText(value, false);
        if (text.lines.length > 0) out.push(text);
        break;
      }
      case "comment": {
        const value = normalizeNewlines(node.value);
        out.push(value === node.value ? node : { ...node, value });
        break;
      }
      case "doctype":
        out.push(node);
        break;
      case "raw":
        out.push(rawText(node));
        break;
      case "element": {
        const target: MutableElement = {
          kind: "element",
          name: node.name,
          attrs: node.attrs,
          children: [],
        };
        out.push(target);
        pending.push([node, target, inPre || PRE_ELEMENTS.has(node.name)]);
        break;
      }
    }
  };

  const fillChildren = (
    source: Element,
    target: MutableElement,
    inPre: boolean,
  ): void => {
    const children: Node[] = [];
    for (const child of source.children) {
      if (child.kind !== "text") {
        children.push(child);
        continue;
      }
      let value = normalizeNewlines(child.value);
      // pre 裡元素之間的換行是內容（#99：有語法上色的程式碼區塊就是這種結構）
      if (!inPre && NEWLINE_ONLY.test(value)) continue;
      if (trimTextLines && !inPre) {
        value = value.includes("\n")
          ? value
              .split("\n")
              .map((line) => trimAscii(line))
              .join("\n")
          : trimAscii(value);
      }
      children.push(value === child.value ? child : { kind: "text", value });
    }

    let from = 0;
    const first = children[0];
    if (first?.kind === "text") {
      from = 1;
      if (first.value.includes("\n")) {
        const text = inPre
          ? preText(first.value)
          : blockText(first.value, true);
        target.children.push(text);
      } else {
        target.children.push({
          kind: "text",
          ws,
          sameLine: true,
          value: first.value,
          lines: [],
          emptyLine: false,
        });
      }
    }
    for (let i = from; i < children.length; i++) {
      convert(children[i] as Node, target.children, inPre);
    }
  };

  // 最上層
  const top = doc.children.map((node) =>
    node.kind === "text"
      ? { ...node, value: normalizeNewlines(node.value) }
      : node,
  );
  const doctypeIndex = top.findIndex((node) => node.kind === "doctype");
  const children: NormalizedNode[] = [];
  top.forEach((node, i) => {
    if (node.kind === "text" && NEWLINE_ONLY.test(node.value)) {
      // 開頭、doctype 之後（沒有 doctype 時 doctypeIndex + 1 也是 0）、元素或註解之後的換行丟掉
      if (i === 0 || i === doctypeIndex + 1) return;
      const prev = top[i - 1];
      if (prev?.kind === "element" || prev?.kind === "comment") return;
    }
    convert(node, children, false);
  });

  for (let item = pending.pop(); item; item = pending.pop()) {
    fillChildren(item[0], item[1], item[2]);
  }

  return { children, attrNamesCaseInsensitive: doc.attrNamesCaseInsensitive };
}
