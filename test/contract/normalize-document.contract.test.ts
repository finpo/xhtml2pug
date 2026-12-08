// 驗收測試：src/normalize/document.ts（RULE-021、022、023、034）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import type { Document, Element } from "../../src/ast.ts";
import { convert } from "../../src/index.ts";
import { normalizeDocument } from "../../src/normalize/document.ts";
import { reference } from "../helpers/reference.ts";

const p: Element = {
  kind: "element",
  name: "p",
  attrs: [],
  children: [{ kind: "text", value: "a" }],
};

describe("RULE-021: doctype 及其前後的註解留在 html 外面（文件前導區）", () => {
  const cases = [
    [
      "<!-- c --><!DOCTYPE html><!-- d -->\n\n<p>a</p>",
      "// c\ndoctype html\n// d\nhtml\n  body\n    p a\n",
    ],
    // 反例：doctype 前面有內容時被包進 body
    ["<p>a</p><!DOCTYPE html>", "html\n  body\n    p a\n    doctype html\n"],
  ] as const;

  it.each(cases)("RULE-021 [5.3.7] %j", (html, expected) => {
    expect(reference(html)).toBe(expected);
  });

  it.each(cases)("RULE-021 [6.0] %j", (html, expected) => {
    expect(convert(html)).toBe(expected);
  });
});

describe("RULE-022: 最上層 head/body 正規化：head 放最前、其他內容依原順序併入 body", () => {
  const cases = [
    [
      "<head><title>t</title></head><body><p>a</p></body><p>after</p>",
      "html\n  head\n    title t\n  body\n    p a\n    p after\n",
    ],
    [
      '<head><title>t</title></head><head><meta charset="utf-8"></head><p>a</p>',
      'html\n  head\n    title t\n  body\n    meta(charset="utf-8")\n    p a\n',
    ],
  ] as const;

  it.each(cases)("RULE-022 [5.3.7] %j", (html, expected) => {
    expect(reference(html)).toBe(expected);
  });

  it.each(cases)("RULE-022 [6.0] %j", (html, expected) => {
    expect(convert(html)).toBe(expected);
  });
});

describe("RULE-023: 多個 body 合併：同名屬性以第一個 body 為準", () => {
  const html =
    '<body class="a"><p>x</p></body><body class="b" id="second" onload="init()"><p>y</p></body>';
  const expected = 'html\n  body#second.a(onload="init()")\n    p x\n    p y\n';

  it("RULE-023 [5.3.7] class 沿用第一個，id、onload 由第二個補上，子節點依序合併", () => {
    expect(reference(html)).toBe(expected);
  });

  it("RULE-023 [6.0] 同上", () => {
    expect(convert(html)).toBe(expected);
  });
});

describe("RULE-034: 沒有 <html> 時自動包上 html > body", () => {
  const cases = [
    ["<p>a</p>", {}, "html\n  body\n    p a\n"],
    ["<!DOCTYPE html><p>a</p>", {}, "doctype html\nhtml\n  body\n    p a\n"],
    ["<p>a</p>", { bodyLess: true }, "p a\n"],
  ] as const;

  it.each(cases)("RULE-034 [5.3.7] %j %j", (html, options, expected) => {
    expect(reference(html, options)).toBe(expected);
  });

  it.each(cases)("RULE-034 [6.0] %j %j", (html, options, expected) => {
    expect(convert(html, options)).toBe(expected);
  });

  it("RULE-034 [6.0] normalizeDocument 包成 html > body；bodyLess 時沿用原物件", () => {
    const doc: Document = {
      children: [p],
      attrNamesCaseInsensitive: true,
      trimTextLines: false,
      whitespaceCondensed: false,
    };
    const options = { bodyLess: false, preserveWhitespace: false };

    expect(normalizeDocument(doc, options).children).toEqual([
      {
        kind: "element",
        name: "html",
        attrs: [],
        children: [{ kind: "element", name: "body", attrs: [], children: [p] }],
      },
    ]);
    // 沒變的節點沿用原物件，不整棵複製（REIMAGINED_ARCHITECTURE.md §1、§9）
    const wrapped = normalizeDocument(doc, options).children[0];
    expect(
      wrapped?.kind === "element" &&
        wrapped.children[0]?.kind === "element" &&
        wrapped.children[0].children[0],
    ).toBe(p);
    expect(normalizeDocument(doc, { ...options, bodyLess: true })).toBe(doc);
  });
});
