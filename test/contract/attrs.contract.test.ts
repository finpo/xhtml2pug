// 驗收測試：src/emit/attrs.ts（RULE-001、007、008、011、012、029）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import {
  emitAttributeName,
  emitAttributeValue,
  emitTagName,
} from "../../src/emit/attrs.ts";
import { convert } from "../../src/index.ts";
import { emitOptionsOf, resolveOptions } from "../../src/options.ts";
import { attrsOfFirst, elementsOf } from "../helpers/html.ts";
import { reference } from "../helpers/reference.ts";
import { renderPug, renderWithFlag } from "../helpers/render.ts";

const BODYLESS = { bodyLess: true } as const;

describe("RULE-001: 屬性值寫成 JS 字串字面值的規則", () => {
  const cases = [
    ["含 ' 用雙引號", `<p title="it's"></p>`, BODYLESS, `p(title="it's")\n`],
    [
      '含 " 用單引號',
      `<p title='Tom &amp; "Jerry"'></p>`,
      BODYLESS,
      `p(title='Tom & "Jerry"')\n`,
    ],
    [
      "結尾反斜線寫成兩個",
      `<p title="a\\"></p>`,
      BODYLESS,
      `p(title="a\\\\")\n`,
    ],
    [
      "NBSP 寫成 \\u00a0",
      `<p title="a b"></p>`,
      BODYLESS,
      `p(title="a\\u00a0b")\n`,
    ],
    [
      "含換行時用模板字串，${ 前面補反斜線",
      `<p title="line1\n\${x}"></p>`,
      BODYLESS,
      "p(title=`line1\n\\${x}`)\n",
    ],
    [
      "doubleQuotes=false 時用單引號並跳脫 '",
      `<p title="it's"></p>`,
      { bodyLess: true, doubleQuotes: false },
      `p(title='it\\'s')\n`,
    ],
    [
      "unescapedAttributes=true 時用 !=",
      `<p title="say &quot;hi&quot;"></p>`,
      { bodyLess: true, unescapedAttributes: true },
      `p(title!="say &quot;hi&quot;")\n`,
    ],
    ["沒有值的屬性", "<input disabled>", BODYLESS, "input(disabled)\n"],
  ] as const;

  it.each(cases)("RULE-001 [5.3.7] %s", (_name, html, options, expected) => {
    expect(reference(html, options)).toBe(expected);
  });

  it.each(cases)("RULE-001 [6.0] %s", (_name, html, options, expected) => {
    expect(convert(html, options)).toBe(expected);
  });

  it.each(cases)(
    "RULE-001 [5.3.7] render 後屬性值與原 HTML 相同：%s",
    (_name, html, options) => {
      const tag = elementsOf(html)[0]?.tag ?? "";
      expect(attrsOfFirst(renderPug(reference(html, options)), tag)).toEqual(
        attrsOfFirst(html, tag),
      );
    },
  );

  it.each(cases)(
    "RULE-001 [6.0] render 後屬性值與原 HTML 相同：%s",
    (_name, html, options) => {
      const tag = elementsOf(html)[0]?.tag ?? "";
      expect(attrsOfFirst(renderPug(convert(html, options)), tag)).toEqual(
        attrsOfFirst(html, tag),
      );
    },
  );

  it("RULE-001 [6.0] emitAttributeValue 選擇引號", () => {
    const options = emitOptionsOf(resolveOptions());
    expect(emitAttributeValue("it's", options)).toBe(`"it's"`);
    expect(emitAttributeValue('Tom & "Jerry"', options)).toBe(
      `'Tom & "Jerry"'`,
    );
  });
});

describe("RULE-007: 標籤名稱與 Pug 關鍵字衝突時改用插值寫法", () => {
  const cases = [
    ["<if>x()</if>", '#{"if"} x()\n'],
    ["<my-widget></my-widget><iframe></iframe>", "my-widget\niframe\n"],
  ] as const;

  it.each(cases)("RULE-007 [5.3.7] %j", (html, expected) => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it('RULE-007 [5.3.7] `#{"if"} x()` render 回 <if>x()</if>，不會執行條件式', () => {
    expect(renderPug(reference("<if>x()</if>", BODYLESS))).toBe("<if>x()</if>");
  });

  it.each(cases)("RULE-007 [6.0] %j", (html, expected) => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it("RULE-007 [6.0] emitTagName", () => {
    expect(emitTagName("if")).toBe('#{"if"}');
    expect(emitTagName("my-widget")).toBe("my-widget");
    expect(emitTagName("iframe")).toBe("iframe");
  });
});

describe("RULE-008: 屬性名稱：照寫、加引號或丟棄", () => {
  const html =
    '<div @click="go" :href="url" [(ngModel)]="v" *ngIf="ok" a+b="1" x"+flag()+"></div>';
  const cases = [
    [
      "attrComma=true",
      BODYLESS,
      `div(@click="go", :href="url", [(ngModel)]="v", *ngIf="ok", 'a+b'="1")\n`,
    ],
    [
      "attrComma=false",
      { bodyLess: true, attrComma: false },
      `div(@click="go" :href="url" '[(ngModel)]'="v" '*ngIf'="ok" 'a+b'="1")\n`,
    ],
  ] as const;

  it.each(cases)("RULE-008 [5.3.7] %s", (_name, options, expected) => {
    expect(reference(html, options)).toBe(expected);
  });

  it('RULE-008 [5.3.7] `x"+flag()+"` 被丟棄，render 時 flag() 不會被呼叫', () => {
    expect(renderWithFlag(reference(html, BODYLESS)).flagCalls).toBe(0);
  });

  it.each(cases)("RULE-008 [6.0] %s", (_name, options, expected) => {
    expect(convert(html, options)).toBe(expected);
  });

  it('RULE-008 [6.0] `x"+flag()+"` 被丟棄，render 時 flag() 不會被呼叫', () => {
    expect(renderWithFlag(convert(html, BODYLESS)).flagCalls).toBe(0);
  });

  it("RULE-008 [6.0] emitAttributeName：照寫、加引號或丟棄", () => {
    expect(emitAttributeName("@click", ", ")).toBe("@click");
    expect(emitAttributeName("*ngIf", ", ")).toBe("*ngIf");
    expect(emitAttributeName("*ngIf", " ")).toBe("'*ngIf'");
    expect(emitAttributeName("a+b", ", ")).toBe("'a+b'");
    expect(emitAttributeName('x"+flag()+"', ", ")).toBeNull();
  });
});

describe("RULE-011: 重複的屬性只保留第一個", () => {
  const cases = [
    [
      "html",
      '<input id="a" id="b" value="1" VALUE="2">',
      'input#a(value="1")\n',
    ],
    [
      "vue",
      '<comp :Prop="a" :prop="b"></comp>',
      'comp(:Prop="a", :prop="b")\n',
    ],
  ] as const;

  it.each(cases)("RULE-011 [5.3.7] parser=%s", (parser, html, expected) => {
    expect(reference(html, { bodyLess: true, parser })).toBe(expected);
  });

  it.each(cases)("RULE-011 [6.0] parser=%s", (parser, html, expected) => {
    expect(convert(html, { bodyLess: true, parser })).toBe(expected);
  });
});

describe("RULE-012: id / class 簡寫的適用條件與位置", () => {
  const plain = '<div id="main" class="btn btn-primary" title="x"></div>';
  const cases = [
    [plain, BODYLESS, '#main.btn.btn-primary(title="x")\n'],
    [
      plain,
      { bodyLess: true, classesAtEnd: true },
      'div#main(title="x").btn.btn-primary\n',
    ],
    [
      '<div id="main_content" class="card__body"></div>',
      BODYLESS,
      'div(id="main_content", class="card__body")\n',
    ],
    [
      '<div id="x(onclick=alert(1))"></div>',
      BODYLESS,
      'div(id="x(onclick=alert(1))")\n',
    ],
  ] as const;

  it.each(cases)("RULE-012 [5.3.7] %j %j", (html, options, expected) => {
    expect(reference(html, options)).toBe(expected);
  });

  it.each(cases)("RULE-012 [6.0] %j %j", (html, options, expected) => {
    expect(convert(html, options)).toBe(expected);
  });
});

describe("RULE-029: 沒有值的 class / style 寫成空字串", () => {
  const html = "<div class></div><p style></p><input disabled>";
  const expected = 'div(class="")\np(style="")\ninput(disabled)\n';
  const rendered = "<div></div><p></p><input disabled>";

  it("RULE-029 [5.3.7] 輸出與 render 結果", () => {
    expect(reference(html, BODYLESS)).toBe(expected);
    expect(renderPug(expected)).toBe(rendered);
  });

  it("RULE-029 [6.0] 輸出與 render 結果", () => {
    expect(convert(html, BODYLESS)).toBe(expected);
    expect(renderPug(convert(html, BODYLESS))).toBe(rendered);
  });
});
