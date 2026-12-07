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
  // 只找最上層的 head / body：原本往深處找，外層的 div 被當成 body、其他內容被丟掉
  [
    `<div><body><p>a</p></body></div><p>b</p>`,
    `html\n  body\n    div\n      body\n        p a\n    p b`,
  ],
  // 多出來的 head / body 拆開、內容放進 body
  [
    `<body class="a"><p>x</p></body><body class="b"><p>y</p></body>`,
    `html\n  body.a\n    p x\n    p y`,
  ],
  // 後面 body 的屬性：第一個 body 沒有的補上，已有的以第一個為準（瀏覽器的做法）
  [
    `<body class="a"><p>x</p></body><body class="b" id="second" onload="init()"><p>y</p></body>`,
    `html\n  body#second.a(onload="init()")\n    p x\n    p y`,
  ],
  [
    `<head><title>t</title></head><head><meta charset="utf-8"></head><p>a</p>`,
    `html\n  head\n    title t\n  body\n    meta(charset="utf-8")\n    p a`,
  ],
  // head 寫在 body 後面時移到前面
  [
    `<body><p>a</p></body><head><title>t</title></head>`,
    `html\n  head\n    title t\n  body\n    p a`,
  ],
])("head / body 的位置：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  // doctype 附近的空行不輸出成 |
  [`<!DOCTYPE html>\n\n<p>a</p>`, `doctype html\nhtml\n  body\n    p a`],
  [`\n\n<!DOCTYPE html>\n\n<p>a</p>`, `doctype html\nhtml\n  body\n    p a`],
  // doctype 前面有內容時瀏覽器忽略它，照原本的做法包進 body
  [`<p>a</p><!DOCTYPE html>`, `html\n  body\n    p a\n    doctype html`],
])("doctype 附近：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("開頭的 BOM 不算 doctype 前面的內容", () => {
  const bom = String.fromCharCode(0xfeff);
  expect(toPug(`${bom}<!DOCTYPE html><p>a</p>`)).toBe(
    `doctype html\nhtml\n  body\n    p a`,
  );
});

test("最上層只有 NBSP 的文字是內容，不當成空白丟掉", () => {
  const nbsp = String.fromCharCode(0xa0);
  // 不經過 trimEnd：JS 的 trim 也會去掉 NBSP
  expect(convert(`<head><title>t</title></head>${nbsp}`)).toBe(
    `html\n  head\n    title t\n  body ${nbsp}\n`,
  );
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
