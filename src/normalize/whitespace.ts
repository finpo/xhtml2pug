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
// - script / style：整段 trim 後每行去掉開頭的空白（:38-46）；F3 改成去掉共同縮排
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
import { isBlockLevel, isHidden } from "./display.ts";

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
 * 5.3.7 用 String#trim，兩個元素之間只有 NBSP 字元（不是 `&nbsp;` 這個參照，文字的參照不解碼）的
 * 文字節點整個消失，顯示成 ab
 */
const ASCII_SPACE_EDGES = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;
const trimAscii = (value: string): string =>
  value.replace(ASCII_SPACE_EDGES, "");
const trimAsciiEnd = (value: string): string =>
  value.replace(/[\t\n\f\r ]+$/, "");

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

const INDENT = /^[ \t]*/;

/**
 * script / style 的內容（F3，RULE-024 的 6.0 處置）：去掉頭尾的空白行與共同縮排，保留相對縮排。
 * 5.3.7 每行去掉開頭的空白，巢狀的程式碼與 CSS 全部擠到同一層。
 * 內容緊接在標籤後面時第一行沒有縮排，共同縮排是空的，每一行照原文（Pug 的區塊以最少的縮排為準）。
 * 中間的空白行寫成空行。只有空白時沒有內容
 */
const rawLines = (value: string): string[] => {
  const lines = value.split("\n");
  let start = 0;
  let end = lines.length;
  while (start < end && trimAscii(lines[start] as string) === "") start++;
  while (end > start && trimAscii(lines[end - 1] as string) === "") end--;
  if (start === end) return [];
  const content = lines.slice(start, end);
  content[content.length - 1] = trimAsciiEnd(content.at(-1) as string);

  let common: string | undefined;
  for (const line of content) {
    if (trimAscii(line) === "") continue;
    const indent = (INDENT.exec(line) as RegExpExecArray)[0];
    if (common === undefined) {
      common = indent;
      continue;
    }
    let same = 0;
    while (same < common.length && common[same] === indent[same]) same++;
    common = common.slice(0, same);
  }
  const width = (common as string).length;
  return content.map((line) =>
    trimAscii(line) === "" ? "" : line.slice(width),
  );
};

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

/** 只有 ASCII 空白的文字（HTML 的空白；NBSP 是內容） */
const ASCII_SPACE_ONLY = /^[\t\n\f\r ]+$/;
const ASCII_SPACE_START = /^[\t\n\f\r ]/;
const ASCII_SPACE_END = /[\t\n\f\r ]$/;

/** 空白一側最近的、會顯示的內容（F2 #98） */
type Neighbor = "inline" | "block" | "none";

/**
 * 節點本身算哪一種內容：註解、script / style、預設不顯示的元素、只有空白的文字略過（skip）。
 * 文字與不在 display.ts 分類表裡的元素（含未知元素、Vue 元件）是 inline；表裡的元素、br、doctype 是 block
 */
function contentKind(node: Node): Neighbor | "skip" {
  if (node.kind === "comment" || node.kind === "raw") return "skip";
  // 只有空白的文字不是內容（它自己的去留也由兩側決定），看它另一側
  if (node.kind === "text") {
    return ASCII_SPACE_ONLY.test(node.value) ? "skip" : "inline";
  }
  if (node.kind === "doctype") return "block";
  if (isHidden(node.name)) return "skip";
  return isBlockLevel(node.name) ? "block" : "inline";
}

/** 清單裡每個位置前面（prev）、後面（next）最近的、會顯示的兄弟節點；找不到是 none */
type Neighbors = {
  readonly prev: readonly Neighbor[];
  readonly next: readonly Neighbor[];
};

/**
 * 正向、反向各掃一次，算出每個位置兩側最近的內容。不能每個位置各自往外掃：只有空白的文字與
 * 略過的節點交錯時（`a <!----> <!----> … b`）會變成平方時間（#105）
 */
function neighborsOf(siblings: readonly Node[]): Neighbors {
  const kinds: Array<Neighbor | "skip"> = [];
  const prev: Neighbor[] = [];
  let nearest: Neighbor = "none";
  for (const node of siblings) {
    prev.push(nearest);
    const kind = contentKind(node);
    kinds.push(kind);
    if (kind !== "skip") nearest = kind;
  }
  // 由後往前收，再反轉成和 siblings 同樣的順序
  const next: Neighbor[] = [];
  nearest = "none";
  for (let i = kinds.length - 1; i >= 0; i--) {
    next.push(nearest);
    const kind = kinds[i] as Neighbor | "skip";
    if (kind !== "skip") nearest = kind;
  }
  next.reverse();
  return { prev, next };
}

/** 每行 trim（5.3.7 vue 路徑的 trimTextLines） */
const trimEachLine = (value: string): string =>
  value.includes("\n")
    ? value
        .split("\n")
        .map((line) => trimAscii(line))
        .join("\n")
    : trimAscii(value);

export function normalizeWhitespace(
  doc: Document,
  options: NormalizeOptions,
): NormalizedDocument {
  const preserve = options.preserveWhitespace;
  const ws: WhitespaceMode = preserve ? "preserve" : "collapse";
  const trimTextLines = doc.trimTextLines && !preserve;
  const condensed = doc.whitespaceCondensed;

  /**
   * `|` 行的文字。lead / trail：原文這一側有空白、而且旁邊是 inline 內容（F2 #98），trim 之後
   * 補回一個空格（Pug 的 `|  x` render 成「 x」）
   */
  const blockText = (
    value: string,
    emptyLine: boolean,
    lead = false,
    trail = false,
  ): NormalizedText => {
    const lines = pipeLines(value, preserve);
    const last = lines.length - 1;
    if (last >= 0) {
      const head = lines[0] as string;
      // 空行（`| `）本身就 render 成一個空白，不再補
      if (lead && head !== "" && !ASCII_SPACE_START.test(head)) {
        lines[0] = ` ${head}`;
      }
      const tail = lines[last] as string;
      if (trail && tail !== "" && !ASCII_SPACE_END.test(tail)) {
        lines[last] = `${tail} `;
      }
    }
    return { kind: "text", ws, sameLine: false, value, lines, emptyLine };
  };

  /**
   * 兄弟節點清單之外、緊鄰清單頭尾的內容是不是 inline（F2 #98）。inline 元素裡第一段文字的開頭、
   * 最後一段文字的結尾，旁邊就是元素外面的內容：`a<code> b</code>` 的空白會顯示。
   * block 元素與最上層沒有「外面」
   */
  type Edges = { readonly prev: boolean; readonly next: boolean };
  const NO_EDGES: Edges = { prev: false, next: false };

  /**
   * 最近用過的兄弟節點清單與它的 neighborsOf，第一次用到時才算。以陣列本身比對，換了清單就重算，
   * 所以結果永遠正確（陣列不會被修改）。只記一個就夠快，前提是清單一次處理一個：convert() 不遞迴、
   * 只把元素放進 pending，由 fillChildren 逐一處理。改成遞迴或交錯處理多個清單時會一直重算
   * （又變回平方時間，#105），要改成每個清單算一次再傳進去
   */
  let cachedSiblings: readonly Node[] | undefined;
  let cachedNeighbors: Neighbors = { prev: [], next: [] };
  const neighbors = (siblings: readonly Node[]): Neighbors => {
    if (siblings !== cachedSiblings) {
      cachedSiblings = siblings;
      cachedNeighbors = neighborsOf(siblings);
    }
    return cachedNeighbors;
  };

  /** 清單裡第 i 個節點某一側最近的內容；清單裡沒有時看清單外面（edges） */
  const side = (
    siblings: readonly Node[],
    i: number,
    step: 1 | -1,
    edges: Edges,
  ): Neighbor => {
    const around = neighbors(siblings);
    const found = (step < 0 ? around.prev : around.next)[i] as Neighbor;
    if (found !== "none") return found;
    return (step < 0 ? edges.prev : edges.next) ? "inline" : "none";
  };

  /** F2 #98：只有空白的文字節點寫成一行 `| `，Pug render 成一個空白 */
  const space: NormalizedText = {
    kind: "text",
    ws,
    sameLine: false,
    value: " ",
    lines: [""],
    emptyLine: false,
  };

  /**
   * 不在第一個位置、5.3.7 會丟掉的空白節點（F2 #98）：vue parser 已經依 Vue 的 condense 決定過，
   * 留下來的一律輸出；html parser 在兩側都是 inline 內容時才輸出
   */
  const keepSpace = (
    siblings: readonly Node[],
    i: number,
    edges: Edges,
  ): boolean =>
    condensed
      ? i > 0 && i < siblings.length - 1
      : side(siblings, i, -1, edges) === "inline" &&
        side(siblings, i, 1, edges) === "inline";

  /**
   * 不在第一個位置的文字。空白節點以外的文字：lead / trail 見 blockText。
   * 5.3.7 已經輸出 `| ` 的空白節點（兩個以上換行，#81）不變
   */
  const laterText = (
    siblings: readonly Node[],
    i: number,
    edges: Edges,
    raw: string,
    value: string,
    out: NormalizedNode[],
  ): void => {
    if (ASCII_SPACE_ONLY.test(raw)) {
      const text = blockText(value, false);
      if (text.lines.length > 0) out.push(text);
      else if (keepSpace(siblings, i, edges)) out.push(space);
      return;
    }
    const lead =
      ASCII_SPACE_START.test(raw) && side(siblings, i, -1, edges) === "inline";
    const trail =
      ASCII_SPACE_END.test(raw) && side(siblings, i, 1, edges) === "inline";
    const text = blockText(value, false, lead, trail);
    if (text.lines.length > 0) out.push(text);
  };

  // 元素的子節點在走到它時才處理（明確的堆疊，深層巢狀不會堆疊溢位）。
  // 第三個值：這個元素本身或祖先是 pre / textarea / listing；第四個值：子節點清單外面的內容
  const pending: Array<readonly [Element, MutableElement, boolean, Edges]> = [];

  /**
   * 文字以外的節點；文字由 fillChildren 與最上層的迴圈處理（要看兩側的兄弟節點）。
   * siblings、i、edges 是這個節點所在的清單與位置，用來算 inline 元素的 Edges
   */
  const convert = (
    node: Exclude<Node, { kind: "text" }>,
    out: NormalizedNode[],
    inPre: boolean,
    siblings: readonly Node[],
    i: number,
    edges: Edges,
  ): void => {
    switch (node.kind) {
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
        const inline = !isBlockLevel(node.name) && !isHidden(node.name);
        pending.push([
          node,
          target,
          inPre || PRE_ELEMENTS.has(node.name),
          inline
            ? {
                prev: side(siblings, i, -1, edges) === "inline",
                next: side(siblings, i, 1, edges) === "inline",
              }
            : NO_EDGES,
        ]);
        break;
      }
    }
  };

  const sameLineText = (value: string): NormalizedText => ({
    kind: "text",
    ws,
    sameLine: true,
    value,
    lines: [],
    emptyLine: false,
  });

  /** 第一段文字（5.3.7：沒有換行時接在標籤同一行、不 trim；有換行時寫成 `|` 行） */
  const firstText = (
    parent: Element,
    siblings: readonly Node[],
    i: number,
    edges: Edges,
    raw: string,
    value: string,
    out: NormalizedNode[],
  ): void => {
    const next = side(siblings, i, 1, edges);
    if (ASCII_SPACE_ONLY.test(raw) && !value.includes("\n")) {
      // F2 #98：block 元素開頭、或後面接著 block 內容時，這個空白不會顯示（`ul  ` 這種輸出拿掉）
      if (
        !condensed &&
        (isBlockLevel(parent.name) || isHidden(parent.name) || next === "block")
      ) {
        return;
      }
      out.push(sameLineText(value));
      return;
    }
    const lead =
      ASCII_SPACE_START.test(raw) && side(siblings, i, -1, edges) === "inline";
    const trail = ASCII_SPACE_END.test(raw) && next === "inline";
    if (value.includes("\n")) {
      out.push(blockText(value, true, lead, trail));
      return;
    }
    // html 的同一行文字本來就不 trim；vue 的逐行 trim 拿掉了頭尾的空白，旁邊是 inline 內容時補回
    let text = value;
    if (lead && !ASCII_SPACE_START.test(text)) text = ` ${text}`;
    if (trail && !ASCII_SPACE_END.test(text)) text = `${text} `;
    out.push(sameLineText(text));
  };

  const fillChildren = (
    source: Element,
    target: MutableElement,
    inPre: boolean,
    edges: Edges,
  ): void => {
    const siblings = source.children;
    const out = target.children;
    let first = true;
    for (let i = 0; i < siblings.length; i++) {
      const child = siblings[i] as Node;
      if (child.kind !== "text") {
        convert(child, out, inPre, siblings, i, edges);
        first = false;
        continue;
      }
      const raw = normalizeNewlines(child.value);
      if (inPre) {
        // F1 #99：pre 裡的文字原樣輸出，元素之間的換行也是內容（有語法上色的程式碼區塊就是這種結構）
        out.push(
          first && !raw.includes("\n") ? sameLineText(raw) : preText(raw),
        );
        first = false;
        continue;
      }
      if (NEWLINE_ONLY.test(raw)) {
        // 5.3.7 一律丟掉，也不算「第一段文字」
        if (!first && keepSpace(siblings, i, edges)) out.push(space);
        continue;
      }
      const value = trimTextLines ? trimEachLine(raw) : raw;
      if (first) firstText(source, siblings, i, edges, raw, value, out);
      else laterText(siblings, i, edges, raw, value, out);
      first = false;
    }
  };

  // 最上層
  const top = doc.children;
  const children: NormalizedNode[] = [];
  top.forEach((node, i) => {
    if (node.kind !== "text") {
      convert(node, children, false, top, i, NO_EDGES);
      return;
    }
    const raw = normalizeNewlines(node.value);
    if (NEWLINE_ONLY.test(raw)) {
      // 5.3.7 在開頭、doctype 之後、元素或註解之後明確丟掉，其他位置的也輸出不了任何行（頭尾的
      // 空白行都去掉）。F2 #98：兩側是 inline 內容時輸出 `| `
      if (keepSpace(top, i, NO_EDGES)) children.push(space);
      return;
    }
    laterText(top, i, NO_EDGES, raw, raw, children);
  });

  for (let item = pending.pop(); item; item = pending.pop()) {
    fillChildren(item[0], item[1], item[2], item[3]);
  }

  return { children, attrNamesCaseInsensitive: doc.attrNamesCaseInsensitive };
}
