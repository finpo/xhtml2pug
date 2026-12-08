// @finpo/xhtml2pug 6.0 的公開 API（AI_NATIVE_SPEC.md §3 /convert；REIMAGINED_ARCHITECTURE.md §1）。
//
// 解析（html / vue）→ 中立 AST → 正規化 → 輸出 Pug。同步、沒有 I/O、不讀環境變數、不修改輸入。
// 函式庫不匯入任何 `node:` 模組（瀏覽器打包可用）；只有 cli.ts 用。

import { emitPug } from "./emit/pug.ts";
import { parseHtml } from "./html/parse.ts";
import { normalizeDocument } from "./normalize/document.ts";
import { normalizeWhitespace } from "./normalize/whitespace.ts";
import {
  emitOptionsOf,
  normalizeOptionsOf,
  parseOptionsOf,
  resolveOptions,
  type Options,
} from "./options.ts";
import { parseVue } from "./vue/parse.ts";

export { ConvertError } from "./errors.ts";
export type { Position, SourceLocation } from "./errors.ts";
export type { Options, ParserName } from "./options.ts";

const BOM = 0xfeff;

/**
 * 把 HTML 或 Vue 樣板轉成 Pug 原始碼（換行一律 LF，結尾一個 `\n`）。
 *
 * @throws {TypeError} html 不是字串，或選項不合法（parser 不是 "html" / "vue"、symbol 不是字串）
 * @throws {ConvertError} vue parser 遇到不合法的樣板（`instanceof SyntaxError`，帶 code、loc）
 */
export function convert(html: string, options?: Options): string {
  if (typeof html !== "string") {
    throw new TypeError(`html must be a string (got ${typeof html})`);
  }
  const resolved = resolveOptions(options);

  // 開頭的 BOM 不是內容（RULE-032）：留著的話 doctype 會被當成「前面有內容」而包進 body
  const source = html.charCodeAt(0) === BOM ? html.slice(1) : html;

  const parseOptions = parseOptionsOf(resolved);
  const parsed =
    resolved.parser === "html"
      ? parseHtml(source, parseOptions)
      : parseVue(source, parseOptions);

  const normalizeOptions = normalizeOptionsOf(resolved);
  const shaped = normalizeDocument(parsed, normalizeOptions);
  const normalized = normalizeWhitespace(shaped, normalizeOptions);

  return emitPug(normalized, emitOptionsOf(resolved));
}
