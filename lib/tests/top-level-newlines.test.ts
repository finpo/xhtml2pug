import { convert } from "../main";

/**
 * bodyLess 時最上層節點之間的換行（#75）。
 *
 * 最上層只有換行的文字節點會被移除（doctype、標籤、註解後面的換行）。開頭的換行前面沒有
 * 節點，原本讀 arr[index - 1].node 就丟 TypeError；沒有 doctype 時剛好被「doctype 的下一個」
 * 這條規則移除，所以只有「開頭換行 + 後面有 doctype」會壞。
 */
const toPug = (html: string) => convert(html, { bodyLess: true }).trimEnd();

test.each([
  [`\n<!DOCTYPE html><p>a</p>`, `doctype html\np a`],
  [`\r\n<!DOCTYPE html>\r\n<p>a</p>`, `doctype html\np a`],
  [`\n  <!DOCTYPE html>\n<p>a</p>`, `doctype html\np a`],
  [`\n<!-- c -->\n<!DOCTYPE html>\n<p>a</p>`, `// c\ndoctype html\np a`],
  // 原本就正常的情況維持不變
  [`<!DOCTYPE html>\n<p>a</p>`, `doctype html\np a`],
  [`\n<p>a</p>`, `p a`],
  [`\n<!-- c -->\n<p>a</p>`, `// c\np a`],
])("開頭的換行：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});
