import { convert } from "../main";

/**
 * 預設選項（bodyLess false）且輸入沒有 <html> 時，包進 html > body（#82）。
 *
 * 原本 doctype 也被包進 body（render 成 <html><body><!DOCTYPE html>…，瀏覽器忽略它、頁面進入
 * quirks mode）；有 head 沒有 body 時只留下 head，其他內容整個消失；有 body 時 body 以外的
 * 節點也被丟掉。
 */
const toPug = (html: string) => convert(html).trimEnd();

test.each([
  [`<!DOCTYPE html><p>a</p>`, `doctype html\nhtml\n  body\n    p a`],
  [`<!DOCTYPE html>\n<p>a</p>`, `doctype html\nhtml\n  body\n    p a`],
  // doctype 前面、緊接在後面的註解跟瀏覽器一樣留在 html 外面
  [
    `<!-- c --><!DOCTYPE html><p>a</p>`,
    `// c\ndoctype html\nhtml\n  body\n    p a`,
  ],
  [
    `<!DOCTYPE html><!-- c --><p>a</p>`,
    `doctype html\n// c\nhtml\n  body\n    p a`,
  ],
])("doctype 留在 html 外面：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  [
    `<!DOCTYPE html><head><title>t</title></head><p>a</p>`,
    `doctype html\nhtml\n  head\n    title t\n  body\n    p a`,
  ],
  [
    `<head><title>t</title></head><body><p>a</p></body><p>after</p>`,
    `html\n  head\n    title t\n  body\n    p a\n    p after`,
  ],
  [`<p>before</p><body><p>a</p></body>`, `html\n  body\n    p before\n    p a`],
])("head / body 以外的內容放進 body，不會消失：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  [`<p>a</p>`, `html\n  body\n    p a`],
  [`<body class="x"><p>a</p></body>`, `html\n  body.x\n    p a`],
  [
    `<head><title>t</title></head><body><p>a</p></body>`,
    `html\n  head\n    title t\n  body\n    p a`,
  ],
  [
    `<!DOCTYPE html><html><body><p>a</p></body></html>`,
    `doctype html\nhtml\n  body\n    p a`,
  ],
])("原本就正常的情況維持不變：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});
