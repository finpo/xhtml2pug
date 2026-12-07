// 驗收測試：src/normalize/whitespace.ts（RULE-010、025、027、041）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { convert } from "../../src/index.ts";
import { textOf, textOfFirst } from "../helpers/html.ts";
import { reference } from "../helpers/reference.ts";
import { renderPug, renderWithFlag } from "../helpers/render.ts";

const BODYLESS = { bodyLess: true } as const;

describe("RULE-010: 內容中的 CR 一律正規化成換行", () => {
  const cases = ["<p>hello\r- flag()</p>", "<p>hello\r\n- flag()</p>"];
  const expected = "p\n  | hello\n  | - flag()\n";

  it.each(cases)(
    "RULE-010 [5.3.7] 單獨的 CR 與 CRLF 都是一個換行：%j",
    (html) => {
      expect(reference(html, BODYLESS)).toBe(expected);
    },
  );

  it("RULE-010 [5.3.7] `- flag()` 是文字，render 時不會執行", () => {
    const { html, flagCalls } = renderWithFlag(reference(cases[0]!, BODYLESS));
    expect(flagCalls).toBe(0);
    expect(textOf(html)).toContain("- flag()");
  });

  it.each(cases)(
    "RULE-010 [6.0] 單獨的 CR 與 CRLF 都是一個換行：%j",
    (html) => {
      expect(convert(html, BODYLESS)).toBe(expected);
    },
  );

  it("RULE-010 [6.0] `- flag()` 是文字，render 時不會執行", () => {
    const { html, flagCalls } = renderWithFlag(convert(cases[0]!, BODYLESS));
    expect(flagCalls).toBe(0);
    expect(textOf(html)).toContain("- flag()");
  });
});

describe("RULE-025: 純排版用的空白節點不輸出（6.0：inline 內容之間的空白輸出成一個空白，#98）", () => {
  const kept = [
    [
      "<!DOCTYPE html>\n<html><body><p>a</p></body></html>",
      {},
      "doctype html\nhtml\n  body\n    p a\n",
    ],
    [
      "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>",
      BODYLESS,
      "ul\n  li a\n  li b\n",
    ],
    ["<p><b>a</b>\n\n<i>b</i></p>", BODYLESS, "p\n  b a\n  | \n  i b\n"],
  ] as const;

  it.each(kept)("RULE-025 [5.3.7] %j", (html, options, expected) => {
    expect(reference(html, options)).toBe(expected);
  });

  it("RULE-025 [5.3.7] 舊行為：inline 元素之間只有空格時被丟掉，render 後 a、b 黏在一起", () => {
    const pug = reference("<p><b>a</b> <i>b</i></p>", BODYLESS);
    expect(pug).toBe("p\n  b a\n  i b\n");
    expect(textOf(renderPug(pug))).toBe("ab");
  });

  it.each(kept)(
    "RULE-025 [6.0] 與 5.3.7 相同：%j",
    (html, options, expected) => {
      expect(convert(html, options)).toBe(expected);
    },
  );

  it.fails(
    "RULE-025 F2 #98 [6.0] html parser：inline 元素之間的空白輸出成 `| `",
    () => {
      const html = "<p><b>a</b> <i>b</i></p>";
      const pug = convert(html, BODYLESS);
      expect(pug).toBe("p\n  b a\n  | \n  i b\n");
      expect(textOf(renderPug(pug))).toBe(textOf(html));
    },
  );

  it.fails(
    "RULE-025 F2 #98 [6.0] html parser：block 元素（li）之間的空白仍然拿掉",
    () => {
      expect(convert("<ul> <li>a</li> <li>b</li> </ul>", BODYLESS)).toBe(
        "ul\n  li a\n  li b\n",
      );
    },
  );

  it.fails(
    "RULE-025 F2 #98 [6.0] vue parser：condense 之後還在的空白節點輸出 `| `",
    () => {
      const options = { bodyLess: true, parser: "vue" } as const;
      expect(convert("<p><b>a</b> <i>b</i></p>", options)).toBe(
        "p\n  b a\n  | \n  i b\n",
      );
      expect(convert("<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>", options)).toBe(
        "ul\n  li a\n  li b\n",
      );
    },
  );
});

describe("RULE-027: 多行文字轉成 piped 行並修剪空白（6.0：pre / textarea / listing 原樣、只去 ASCII 空白，#99）", () => {
  const nested =
    "<div><p>\n    Hello World.\n    blah\n\n    blah\n  </p></div>";
  const nestedExpected =
    "div\n  p\n    | Hello World.\n    | blah\n    | \n    | blah\n";

  it("RULE-027 [5.3.7] 層級 2 的多行文字輸出成四行 `|`", () => {
    expect(reference(nested, BODYLESS)).toBe(nestedExpected);
  });

  it("RULE-027 [6.0] 同上", () => {
    expect(convert(nested, BODYLESS)).toBe(nestedExpected);
  });

  // 開頭不放換行：瀏覽器解析時會拿掉 pre / textarea / listing 開頭的第一個換行
  const verbatim = [
    ["pre", "<pre>  a\n    b\n</pre>"],
    ["textarea", "<textarea>  a\n    b\n</textarea>"],
    ["listing", "<listing>  a\n    b\n</listing>"],
  ] as const;

  it("RULE-027 [5.3.7] 舊行為：pre 的縮排被修剪掉", () => {
    const pug = reference(verbatim[0][1], BODYLESS);
    expect(pug).toBe("pre\n  | a\n  | b\n");
    expect(textOfFirst(renderPug(pug), "pre")).toBe("a\nb");
  });

  it.fails.each(verbatim)(
    "RULE-027 F1 #99 [6.0] html parser：%s 的文字 render 後與原文相同",
    (tag, html) => {
      const rendered = renderPug(convert(html, BODYLESS));
      expect(textOfFirst(rendered, tag)).toBe(textOfFirst(html, tag));
    },
  );

  it.fails(
    "RULE-027 F1 #99 [6.0] vue parser：pre 的文字 render 後與原文相同",
    () => {
      const html = verbatim[0][1];
      const rendered = renderPug(
        convert(html, { bodyLess: true, parser: "vue" }),
      );
      expect(textOfFirst(rendered, "pre")).toBe(textOfFirst(html, "pre"));
    },
  );

  it("RULE-027 [5.3.7] 舊行為：多行文字逐行 trim 時連 NBSP 一起拿掉", () => {
    expect(reference("<p>\n a \nb</p>", BODYLESS)).toBe("p\n  | a\n  | b\n");
  });

  it.fails("RULE-027 F1 #99 [6.0] trim 只去 ASCII 空白，NBSP 是內容", () => {
    expect(convert("<p>\n a \nb</p>", BODYLESS)).toBe("p\n  |  a \n  | b\n");
  });
});

describe("RULE-041: 標籤的第一段文字接在同一行", () => {
  const cases = [
    [
      '<p>Hey there, <a href="#">html2jade</a></p>',
      'p Hey there, \n  a(href="#") html2jade\n',
    ],
    ["<p>line1\nline2</p>", "p\n  | line1\n  | line2\n"],
  ] as const;

  it.each(cases)("RULE-041 [5.3.7] %j", (html, expected) => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it.each(cases)("RULE-041 [6.0] %j", (html, expected) => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });
});
