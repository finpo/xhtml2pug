// 驗收測試：src/options.ts、src/index.ts（RULE-032、033、035；Checkpoint 1 第 2 項；介面 /convert）。
//
// 慣例（test/contract/ 全部相同）：
// - 「[5.3.7]」參照版的行為：保留的規則拿它當期望值，刻意修正的規則用它記錄舊行為。現在就會通過。
// - 「[6.0]」6.0 的行為。還沒實作的用 it.fails 標成 expected-failure；實作後測試會轉為失敗，
//   提醒把 .fails 拿掉。
import { describe, expect, it } from "vitest";

import { convert, ConvertError } from "../../src/index.ts";
import {
  DEFAULTS,
  OPTION_KEYS,
  resolveOptions,
  type Options,
} from "../../src/options.ts";
import { reference, referenceError } from "../helpers/reference.ts";

describe("介面 /convert：輸入驗證", () => {
  it.each([123, null, undefined, {}, ["<p>"]])(
    "IN-1 [6.0] html 不是字串時丟 TypeError：%j",
    (html) => {
      expect(() => convert(html as unknown as string)).toThrow(TypeError);
    },
  );

  it("IN-1 [6.0] 選項不是物件時丟 TypeError", () => {
    expect(() => convert("<p>a</p>", "bodyLess" as unknown as Options)).toThrow(
      TypeError,
    );
  });

  it.each([1, null, true])(
    "IN-1 [6.0] symbol 不是字串時丟 TypeError：%j",
    (symbol) => {
      expect(() => resolveOptions({ symbol } as unknown as Options)).toThrow(
        TypeError,
      );
    },
  );
});

describe("RULE-032: 開頭的 BOM 不算內容", () => {
  const html = "\ufeff<!DOCTYPE html><p>a</p>";
  const expected = "doctype html\nhtml\n  body\n    p a\n";

  it("RULE-032 [5.3.7] BOM 拿掉，doctype 留在 html 外面", () => {
    expect(reference(html)).toBe(expected);
  });

  it("RULE-032 [6.0] BOM 拿掉，doctype 留在 html 外面", () => {
    expect(convert(html)).toBe(expected);
  });

  it("RULE-032 [6.0] 只拿掉開頭的一個 BOM，與 5.3.7 相同", () => {
    const input = "<p>\ufeffa</p>";
    expect(convert(input, { bodyLess: true })).toBe(
      reference(input, { bodyLess: true }),
    );
  });

  // 5.3.7 用 String#trim 把第二個 BOM（U+FEFF，零寬不換行空白）當空白丟掉；F1 之後 trim 只去
  // ASCII 空白，它是內容（與 NBSP 相同）
  it("RULE-032 F1 [6.0] 第二個 BOM 是內容，不會被 trim 掉", () => {
    const input = "\ufeff\ufeff<p>a</p>";
    expect(reference(input, { bodyLess: true })).toBe("p a\n");
    expect(convert(input, { bodyLess: true })).toBe("| \ufeff\np a\n");
  });
});

describe("RULE-033: 解析器選擇（6.0：parser 只能是 html 或 vue）", () => {
  const html = "<div><p></div>";

  it("RULE-033 [5.3.7] 'HTML'、'xml' 這類值也走 Vue 解析器，丟出 Vue 的錯誤", () => {
    for (const parser of ["HTML", "xml", "vue"]) {
      const error = referenceError(html, { parser });
      expect(error).toBeInstanceOf(SyntaxError);
      expect((error as Error).message).toBe("Element is missing end tag.");
    }
  });

  it.each(["HTML", "xml", "", "Vue", 1, null])(
    "RULE-033 [6.0] parser 是 %j 時 resolveOptions 丟 TypeError",
    (parser) => {
      expect(() => resolveOptions({ parser } as unknown as Options)).toThrow(
        TypeError,
      );
    },
  );

  it("RULE-033 [6.0] parser 不合法時 convert() 在解析之前就丟 TypeError", () => {
    expect(() =>
      convert(html, { parser: "HTML" } as unknown as Options),
    ).toThrow(TypeError);
    expect(() =>
      convert(html, { parser: "xml" } as unknown as Options),
    ).toThrow(/parser must be "html" or "vue"/);
  });

  it("RULE-033 [6.0] 'html'、'vue' 照用，沒給時是 html", () => {
    expect(resolveOptions({ parser: "html" }).parser).toBe("html");
    expect(resolveOptions({ parser: "vue" }).parser).toBe("vue");
    expect(resolveOptions({}).parser).toBe("html");
  });

  it("RULE-033 [6.0] parser: 'vue' 時標籤沒結束丟 ConvertError（訊息、code、loc 與 5.3.7 相同）", () => {
    const expected = referenceError(html, { parser: "vue" }) as {
      message: string;
      code: number;
      loc: { start: unknown };
    };
    let actual: unknown;
    try {
      convert(html, { parser: "vue" });
    } catch (error) {
      actual = error;
    }
    expect(actual).toBeInstanceOf(ConvertError);
    expect(actual).toBeInstanceOf(SyntaxError);
    const error = actual as ConvertError;
    expect(error.message).toBe("Element is missing end tag.");
    expect(error.message).toBe(expected.message);
    expect(error.code).toBe(expected.code);
    expect(error.loc.start).toEqual({ line: 1, column: 6, offset: 5 });
    expect(error.loc.start).toEqual(expected.loc.start);
  });
});

describe("RULE-035: convert() 的預設選項（6.0：undefined 當成沒給、只讀公開選項）", () => {
  const html = '<a href="x" title="y">go</a>';
  const expected = 'a(href="x", title="y") go\n';

  it("RULE-035 [5.3.7] 只給 bodyLess 時：逗號分隔、雙引號", () => {
    expect(reference(html, { bodyLess: true })).toBe(expected);
  });

  it("RULE-035 [5.3.7] 舊行為：undefined 蓋掉預設值、不認得的鍵蓋掉內部值", () => {
    expect(() =>
      reference("<div><p>x</p></div>", { bodyLess: true, symbol: undefined }),
    ).toThrow(TypeError);
    expect(() =>
      reference("<div><p></div>", { bodyLess: true, parser: undefined }),
    ).toThrow("Element is missing end tag.");
    expect(
      reference("<p>a & b</p>", { bodyLess: true, encode: undefined }),
    ).toBe("p a & b\n");
    expect(reference(html, { bodyLess: true, attrSep: "|" })).toBe(
      'a(href="x"|title="y") go\n',
    );
  });

  it("RULE-035 [6.0] 預設值：attrComma、doubleQuotes、encode 是 true，symbol 兩個空白，parser html", () => {
    const resolved = resolveOptions({ bodyLess: true });
    expect(resolved).toEqual({
      bodyLess: true,
      attrComma: true,
      encode: true,
      doubleQuotes: true,
      inlineCSS: false,
      symbol: "  ",
      parser: "html",
      classesAtEnd: false,
      preserveWhitespace: false,
      unescapedAttributes: false,
      escapeInterpolation: false,
      attrSep: ", ",
    });
    expect(resolveOptions()).toEqual({ ...DEFAULTS, attrSep: ", " });
    expect(resolveOptions(null)).toEqual({ ...DEFAULTS, attrSep: ", " });
  });

  it("RULE-035 [6.0] 值是 undefined 的選項當成沒給", () => {
    const allUndefined = Object.fromEntries(
      OPTION_KEYS.map((key) => [key, undefined]),
    ) as Options;
    expect(resolveOptions(allUndefined)).toEqual(resolveOptions());
  });

  it("RULE-035 CP1-2 [6.0] 只讀公開選項：attrSep、level 等鍵不生效", () => {
    const resolved = resolveOptions({
      bodyLess: true,
      attrSep: "|",
      level: 3,
    } as unknown as Options);
    expect(resolved.attrSep).toBe(", ");
    expect(resolved).not.toHaveProperty("level");
    expect(Object.keys(resolved).toSorted()).toEqual(
      [...OPTION_KEYS, "attrSep"].toSorted(),
    );
  });

  it("RULE-035 CP1-2 [6.0] 不讀原型鏈上的屬性", () => {
    const inherited = Object.create({
      bodyLess: true,
      parser: "xml",
    }) as Options;
    expect(resolveOptions(inherited)).toEqual(resolveOptions());
  });

  it("RULE-035 [6.0] attrComma=false 時屬性分隔是一個空白", () => {
    expect(resolveOptions({ attrComma: false }).attrSep).toBe(" ");
  });

  it("RULE-035 [6.0] convert(html, { bodyLess: true }) 的輸出", () => {
    expect(convert(html, { bodyLess: true })).toBe(expected);
  });

  it("RULE-035 [6.0] undefined 與不認得的鍵不改變輸出", () => {
    const options = {
      bodyLess: true,
      symbol: undefined,
      parser: undefined,
      encode: undefined,
      attrSep: "|",
    } as unknown as Options;
    expect(convert(html, options)).toBe(expected);
    expect(convert("<div><p>x</p></div>", options)).toBe("div\n  p x\n");
    expect(convert("<p>a & b</p>", options)).toBe("p a &amp; b\n");
  });
});
