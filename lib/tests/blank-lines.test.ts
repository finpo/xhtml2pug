import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * 元素之間的空行（#81）。
 *
 * compileText 會保留文字中間的空行（輸出成 | ），但整個文字節點只有空白與換行時（元素之間
 * 排版用的空行），保留下來就成了多出來的一行 | ，render 後多一個空白。只有空格或只有一個換行
 * 的節點原本就不輸出，兩個以上的換行也一樣不輸出。
 */
const toPug = (html: string, options: Partial<PublicOptions> = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

test.each([
  [`<p>a</p>\n\n<p>b</p>`, `p a\np b`],
  [`<p>a</p>\n  \n<p>b</p>`, `p a\np b`],
  [`\n\n<p>a</p>\n\n`, `p a`],
  [`<div><p>a</p>\n\n<p>b</p></div>`, `div\n  p a\n  p b`],
  [`<div>\n\n  <p>a</p>\n\n</div>`, `div\n  p a`],
])("只有空白的文字節點不輸出：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("預設選項（包進 html > body）也一樣", () => {
  expect(convert(`<p>a</p>\n\n<p>b</p>`).trimEnd()).toBe(
    `html\n  body\n    p a\n    p b`,
  );
});

test.each([
  // 文字中間的空行照舊保留
  [`<p>a\n\nb</p>`, `p\n  | a\n  | \n  | b`],
])("原本的行為不變：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("preserveWhitespace 時照舊保留", () => {
  expect(toPug(`<p>a</p>\n\n<p>b</p>`, { preserveWhitespace: true })).toBe(
    `p a\n| \np b`,
  );
});
