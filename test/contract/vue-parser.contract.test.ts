// 驗收測試：src/vue/parse.ts（RULE-005、006、017、036、037）。慣例見 options.contract.test.ts 開頭。
import { NodeTypes, parse as vueParse } from "@vue/compiler-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { convert } from "../../src/index.ts";
import { parseVue, VUE_PARSER_OPTIONS } from "../../src/vue/parse.ts";
import { textOfFirst } from "../helpers/html.ts";
import { reference, referenceInChildProcess } from "../helpers/reference.ts";
import { renderPug } from "../helpers/render.ts";

const VUE = { bodyLess: true, parser: "vue" } as const;
const DECODE = { decodeAttributes: true } as const;

/** 用 Vue 自己的 parser 看 render 後的 HTML：第一個元素的子節點種類 */
function vueChildTypes(html: string): NodeTypes[] {
  const [first] = vueParse(html, { comments: true }).children;
  return first?.type === NodeTypes.ELEMENT
    ? first.children.map((child) => child.type)
    : [];
}

describe("RULE-005: 屬性值取自原始寫法並去掉外層引號", () => {
  const html = "<button @click = 'go()' disabled title=\"\"></button>";
  const expected = 'button(@click="go()", disabled, title="")\n';

  it("RULE-005 [5.3.7] = 兩側空白與外層引號去掉；沒有值與空字串不同", () => {
    expect(reference(html, VUE)).toBe(expected);
  });

  it("RULE-005 [6.0] 同上", () => {
    expect(convert(html, VUE)).toBe(expected);
  });

  it("RULE-005 [6.0] AST：@click 是 go()、disabled 沒有值、title 是空字串", () => {
    const doc = parseVue(html, DECODE);
    expect(doc.attrNamesCaseInsensitive).toBe(false);
    expect(doc.children[0]).toEqual({
      kind: "element",
      name: "button",
      attrs: [
        { name: "@click", value: "go()" },
        { name: "disabled" },
        { name: "title", value: "" },
      ],
      children: [],
    });
  });
});

describe("RULE-006: class 屬性值的空白合併（vue parser）", () => {
  const html = '<div class="  card\n    active  "></div>';

  it("RULE-006 [5.3.7] vue parser：class 的值是 `card active`，輸出 .card.active", () => {
    expect(reference(html, VUE)).toBe(".card.active\n");
  });

  it("RULE-006 [5.3.7] html parser 不合併（這條規則只在 vue 路徑）", () => {
    expect(reference(html, { bodyLess: true })).toBe(
      "div(class=`  card\n    active  `)\n",
    );
  });

  it("RULE-006 [6.0] vue parser 輸出 .card.active", () => {
    expect(convert(html, VUE)).toBe(".card.active\n");
  });

  it("RULE-006 [6.0] AST 的 class 值是 `card active`", () => {
    const doc = parseVue(html, DECODE);
    expect(doc.children[0]).toMatchObject({
      attrs: [{ name: "class", value: "card active" }],
    });
  });

  it("RULE-006 [6.0] html parser 與 5.3.7 相同（不合併）", () => {
    expect(convert(html, { bodyLess: true })).toBe(
      reference(html, { bodyLess: true }),
    );
  });
});

describe("RULE-017: 還原被 Vue parser 吃掉的 v-pre（防樣板注入）", () => {
  const html = '<div id="a" v-pre :title="x">{{ raw }}</div>';
  const expected = '#a(v-pre, :title="x") {{ raw }}\n';

  it("RULE-017 [5.3.7] v-pre 依原位置補回，{{ raw }} 保留為文字", () => {
    expect(reference(html, VUE)).toBe(expected);
  });

  it("RULE-017 [5.3.7] render 後 Vue 仍然不編譯 {{ raw }}（是文字，不是插值）", () => {
    expect(vueChildTypes(renderPug(reference(html, VUE)))).toEqual([
      NodeTypes.TEXT,
    ]);
  });

  it("RULE-017 [6.0] 同上：輸出", () => {
    expect(convert(html, VUE)).toBe(expected);
  });

  it("RULE-017 [6.0] 同上：render 後 Vue 仍然不編譯 {{ raw }}", () => {
    expect(vueChildTypes(renderPug(convert(html, VUE)))).toEqual([
      NodeTypes.TEXT,
    ]);
  });

  it("RULE-017 [6.0] AST：屬性依序為 id、v-pre（沒有值）、:title", () => {
    const doc = parseVue(html, DECODE);
    expect(doc.children[0]).toEqual({
      kind: "element",
      name: "div",
      attrs: [
        { name: "id", value: "a" },
        { name: "v-pre" },
        { name: ":title", value: "x" },
      ],
      children: [{ kind: "text", value: "{{ raw }}" }],
    });
  });
});

describe("RULE-036: 節點種類對應與內容保留（6.0：一律保留註解，不隨 NODE_ENV 改變）", () => {
  const html =
    "<!--  note  --><p>Hi {{ name }} &amp; co</p><style> .a{} </style>";
  const expected =
    "// note\np Hi\n  | {{ name }}\n  | &amp; co\nstyle.\n  .a{}\n";
  const originalNodeEnv = process.env["NODE_ENV"];

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = originalNodeEnv;
  });

  it("RULE-036 [5.3.7] 非 production：註解、插值、未解碼的 entity、style 內容", () => {
    // 5.3.7 與 6.0 共用同一份 @vue/compiler-dom，它依載入時的 NODE_ENV 選 build。在子 process
    // 明確用 development，用 NODE_ENV=production 跑整套測試時也測同一件事（#102）
    expect(
      referenceInChildProcess(html, VUE, { NODE_ENV: "development" }),
    ).toBe(expected);
  });

  it("RULE-036 [5.3.7] 舊行為：NODE_ENV=production 時註解消失", () => {
    expect(referenceInChildProcess(html, VUE, { NODE_ENV: "production" })).toBe(
      "p Hi\n  | {{ name }}\n  | &amp; co\nstyle.\n  .a{}\n",
    );
  });

  it("RULE-036 [6.0] 明確傳入 comments: true 與其他 parser 選項（§5）", () => {
    expect(VUE_PARSER_OPTIONS.comments).toBe(true);
    expect(VUE_PARSER_OPTIONS.whitespace).toBe("condense");
    // decodeEntities 只在打包版（esm-bundler，預設用 innerHTML 解碼）覆寫；Node 版（cjs）沒有這個
    // 預設值，收到這個選項時每次 parse 都會 console.warn，所以不傳
    expect(VUE_PARSER_OPTIONS.decodeEntities).toBeUndefined();
    expect(VUE_PARSER_OPTIONS.onError).toBeUndefined();
    expect(typeof VUE_PARSER_OPTIONS.onWarn).toBe("function");
  });

  it("RULE-036 [6.0] 解析時不寫 stderr（函式庫沒有副作用）", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      parseVue(html, DECODE);
      convert(html, VUE);
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it("RULE-036 [6.0] AST：註解是 note；p 的子節點是 `Hi `、`{{ name }}`、` &amp; co`", () => {
    const doc = parseVue(html, DECODE);
    expect(doc.children[0]).toEqual({ kind: "comment", value: "note" });
    expect(doc.children[1]).toMatchObject({
      kind: "element",
      name: "p",
      children: [
        { kind: "text", value: "Hi " },
        { kind: "text", value: "{{ name }}" },
        { kind: "text", value: " &amp; co" },
      ],
    });
  });

  it("RULE-036 [6.0] NODE_ENV=production 也保留註解；style 內容是 .a{}", () => {
    process.env["NODE_ENV"] = "production";
    const pug = convert(html, VUE);
    expect(pug.startsWith("// note\n")).toBe(true);
    expect(textOfFirst(renderPug(pug), "style")?.trim()).toBe(".a{}");
  });
});

describe("RULE-037: 屬性名稱與順序照原始寫法保留", () => {
  const html = '<li v-for="i in xs" :key="i.id" @click.stop="go" #item></li>';
  const expected =
    'li(v-for="i in xs", :key="i.id", @click.stop="go", #item)\n';

  it("RULE-037 [5.3.7] 縮寫不展開、修飾子保留、順序不變", () => {
    expect(reference(html, VUE)).toBe(expected);
  });

  it("RULE-037 [6.0] 同上", () => {
    expect(convert(html, VUE)).toBe(expected);
  });

  it("RULE-037 [6.0] AST 的屬性名稱依序為 v-for、:key、@click.stop、#item", () => {
    const doc = parseVue(html, DECODE);
    const [li] = doc.children;
    expect(li?.kind === "element" ? li.attrs.map((a) => a.name) : []).toEqual([
      "v-for",
      ":key",
      "@click.stop",
      "#item",
    ]);
  });
});
