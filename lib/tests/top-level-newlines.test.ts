import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * 最上層節點之間的換行（#75）。
 *
 * 最上層只有換行的文字節點會被移除（doctype、標籤、註解後面的換行）。開頭的換行前面沒有
 * 節點，原本讀 arr[index - 1].node 就丟 TypeError；沒有 doctype 時剛好被「doctype 的下一個」
 * 這條規則移除，所以只有「開頭換行 + 後面有 doctype」會壞。bodyLess，以及預設選項下輸入
 * 本身有 <html>（不另外包 html > body，例如 CLI 讀第一行是空行的完整 HTML 檔）都會走到這裡。
 */
const toPug = (html: string, options: Partial<PublicOptions> = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

test.each([
  [`\n<!DOCTYPE html><p>a</p>`, `doctype html\np a`],
  [`\r\n<!DOCTYPE html>\r\n<p>a</p>`, `doctype html\np a`],
  // 單獨的 CR 先被換成換行，再被移除
  [`\r<!DOCTYPE html><p>a</p>`, `doctype html\np a`],
  [`\n  <!DOCTYPE html>\n<p>a</p>`, `doctype html\np a`],
  [`\n<!-- c -->\n<!DOCTYPE html>\n<p>a</p>`, `// c\ndoctype html\np a`],
])("開頭換行後面有 doctype：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("預設選項、輸入有 <html> 時同樣不丟例外", () => {
  const html = `\n<!DOCTYPE html>\n<html><body><p>a</p></body></html>`;

  expect(toPug(html, { bodyLess: false })).toBe(
    `doctype html\nhtml\n  body\n    p a`,
  );
});

test.each([
  [`<!DOCTYPE html>\n<p>a</p>`, `doctype html\np a`],
  [`\n<p>a</p>`, `p a`],
  [`\n<!-- c -->\n<p>a</p>`, `// c\np a`],
])("原本就正常的情況維持不變：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});
