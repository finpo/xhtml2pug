// 驗收測試：src/ast.ts（RULE-042）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import type { Node, NodeKind } from "../../src/ast.ts";
import { parseHtml } from "../../src/html/parse.ts";
import { convert } from "../../src/index.ts";
import { reference } from "../helpers/reference.ts";

/** 窮舉每一種節點；漏掉一種時 tsc（pnpm typecheck）在 default 分支報錯 */
function describeNode(node: Node): string {
  switch (node.kind) {
    case "element":
      return `element ${node.name} (${node.children.length})`;
    case "text":
      return `text ${node.value}`;
    case "comment":
      return `comment ${node.value}`;
    case "doctype":
      return "doctype";
    case "raw":
      return `raw ${node.name}`;
    default: {
      const unreachable: never = node;
      return unreachable;
    }
  }
}

describe("RULE-042: 文件內容模型：節點種類與屬性有值／無值的區別", () => {
  const html = '<input disabled><p title="">x</p>';
  const expected = 'input(disabled)\np(title="") x\n';

  it("RULE-042 [5.3.7] 沒有值的屬性與空字串的值輸出不同", () => {
    expect(reference(html, { bodyLess: true })).toBe(expected);
  });

  it("RULE-042 [6.0] AST 是 discriminated union：element、text、comment、doctype、raw", () => {
    const kinds: readonly NodeKind[] = [
      "element",
      "text",
      "comment",
      "doctype",
      "raw",
    ];
    const samples: readonly Node[] = [
      { kind: "element", name: "p", attrs: [], children: [] },
      { kind: "text", value: "x" },
      { kind: "comment", value: " c " },
      { kind: "doctype", attrs: [] },
      { kind: "raw", name: "script", attrs: [], value: "" },
    ];
    expect(samples.map((n) => n.kind)).toEqual(kinds);
    expect(samples.map(describeNode)).toEqual([
      "element p (0)",
      "text x",
      "comment  c ",
      "doctype",
      "raw script",
    ]);
  });

  it("RULE-042 [6.0] disabled 沒有 value 欄位，title 的 value 是空字串", () => {
    const doc = parseHtml(html, { decodeAttributes: true });
    const [input, p] = doc.children;
    expect(input).toEqual({
      kind: "element",
      name: "input",
      attrs: [{ name: "disabled" }],
      children: [],
    });
    const disabled = input?.kind === "element" ? input.attrs[0] : undefined;
    expect(disabled && Object.hasOwn(disabled, "value")).toBe(false);
    expect(p).toEqual({
      kind: "element",
      name: "p",
      attrs: [{ name: "title", value: "" }],
      children: [{ kind: "text", value: "x" }],
    });
  });

  it('RULE-042 [6.0] 輸出 input(disabled) 與 p(title="")', () => {
    expect(convert(html, { bodyLess: true })).toBe(expected);
  });
});
