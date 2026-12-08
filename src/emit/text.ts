// 文字、區塊、註解與 doctype 的輸出（RULE-024、026、027 的格式、028；REIMAGINED_ARCHITECTURE.md §7）。
//
// 只照正規化算好的欄位（ws、sameLine、lines）寫格式，不做空白決策。
//
// escapeInterpolation 的範圍（§7）：
// | 位置                         | 跳脫 |
// |------------------------------|------|
// | 文字（同一行、`|` 行）       | 是   |
// | `script.`、`style.` 區塊     | 是   |
// | 多行註解的內容               | 是   |
// | 單行註解 `// x`              | 否（Pug 不插值；加 `\` 會改變輸出） |
// | 屬性值                       | 否（emit/attrs.ts） |
// | RULE-007 的 `#{"if"}` 標籤   | 絕不 |
import type { Comment, NormalizedRawText, NormalizedText } from "../ast.ts";
import { encodeText } from "../entities.ts";
import type { EmitOptions } from "../options.ts";

/** doctype 一律輸出成 HTML5，public / system identifier 全部捨棄（RULE-026） */
export const DOCTYPE_LINE = "doctype html";

const INTERPOLATION = /[#!]\{|#\[/g;

/**
 * 每個 `#{`、`!{`、`#[` 前面補一個 `\`（§7）。原文的 `\#{x}` 因此輸出成 `\\#{x}`，render 回 `\#{x}`。
 */
export function escapeInterpolation(text: string): string {
  return text.replace(INTERPOLATION, (match) => "\\" + match);
}

/** 文字內容：依選項做 entity 編碼與插值跳脫 */
const textContent = (text: string, options: EmitOptions): string => {
  const encoded = options.encode ? encodeText(text) : text;
  return options.escapeInterpolation ? escapeInterpolation(encoded) : encoded;
};

/** 接在標籤同一行的文字（RULE-041）：標籤後面一個空白，原文不 trim */
export function emitInlineText(
  node: NormalizedText,
  options: EmitOptions,
): string {
  return " " + textContent(node.value, options);
}

/** 文字：寫成 `|` 行（RULE-027）。片段推進 out */
export function emitText(
  node: NormalizedText,
  indent: string,
  options: EmitOptions,
  out: string[],
): void {
  if (node.lines.length === 0) {
    // 5.3.7：第一段多行文字整段都是空白時，標籤行後面多一個空行
    if (node.emptyLine) out.push("");
    return;
  }
  // 5.3.7 把整段（含縮排與 `| `）一起編碼；縮排與 `| ` 只有在縮排字元本身是 & < > " ' 時才受影響
  const pipe = textContent(indent, options) + "|";
  for (const line of node.lines) {
    // pre 的空行寫成單獨的 `|`：Pug 把 `| `（後面有空白、沒有字）render 成一個空白，
    // 原樣輸出的內容會多出空白（F1）。其他地方照 5.3.7 寫成 `| `
    out.push(
      line === "" && node.ws === "pre"
        ? pipe
        : `${pipe} ${textContent(line, options)}`,
    );
  }
}

/** 註解：單行 `// x`，多行時內容寫在 `//` 底下的區塊（RULE-024） */
export function emitComment(
  node: Comment,
  indent: string,
  childIndent: string,
  options: EmitOptions,
  out: string[],
): void {
  const value = node.value.trim();
  if (!value.includes("\n")) {
    out.push(`${indent}// ${value}`);
    return;
  }
  const escape = options.escapeInterpolation
    ? escapeInterpolation
    : (s: string) => s;
  out.push(
    `${indent}//\n` +
      value
        .split("\n")
        .map((line) => childIndent + escape(line.trim()))
        .join("\n"),
  );
}

/** script / style：`script.` 區塊，沒有內容時只寫標籤行（RULE-024） */
export function emitRawText(
  node: NormalizedRawText,
  head: string,
  childIndent: string,
  options: EmitOptions,
  out: string[],
): void {
  if (node.lines.length === 0) {
    out.push(head);
    return;
  }
  const escape = options.escapeInterpolation
    ? escapeInterpolation
    : (s: string) => s;
  out.push(
    head +
      ".\n" +
      node.lines.map((line) => childIndent + escape(line)).join("\n"),
  );
}
