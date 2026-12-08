// 驗收測試：src/normalize/whitespace.ts（RULE-010、025、027、041）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { convert } from "../../src/index.ts";
import { textOf, textOfFirst, visibleTextOf } from "../helpers/html.ts";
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

  // 只有 inline 內容的輸入：render 後的可見文字（textContent）要與原文相同
  const inline = [
    ["<p><b>a</b> <i>b</i></p>", "p\n  b a\n  | \n  i b\n"],
    ["<p><b>a</b>\n<i>b</i></p>", "p\n  b a\n  | \n  i b\n"],
    ["<p><b>a</b>\n  <i>b</i></p>", "p\n  b a\n  | \n  i b\n"],
    ["<p>x <b>a</b> <i>b</i> y</p>", "p x \n  b a\n  | \n  i b\n  |  y\n"],
    // 註解與預設不顯示的元素略過，看它們另一側的內容
    [
      "<p><b>a</b> <!-- c --> <i>b</i></p>",
      "p\n  b a\n  | \n  // c\n  | \n  i b\n",
    ],
    ["<b>a</b> <i>b</i>", "b a\n| \ni b\n"],
    ["<span> <b>a</b></span>", "span  \n  b a\n"],
    [
      "<b>a</b> <script>x</script> <i>b</i>",
      "b a\n| \nscript.\n  x\n| \ni b\n",
    ],
    // 文字開頭、結尾的空白，旁邊是 inline 元素時也會顯示（Checkpoint 2 之後追加的 F2 範圍）
    ["<p>Hello <a>link</a> world</p>", "p Hello \n  a link\n  |  world\n"],
    ["<p>Hello <a>link</a>\n  world</p>", "p Hello \n  a link\n  |  world\n"],
    ["<p><b>a</b> b\n  c <i>d</i></p>", "p\n  b a\n  |  b\n  | c \n  i d\n"],
    ["<p>\n  Hello\n  <a>x</a></p>", "p\n  | Hello \n  a x\n"],
  ] as const;

  it.each(inline)(
    "RULE-025 F2 #98 [6.0] html parser：inline 內容之間的空白輸出成一個空白：%j",
    (html, expected) => {
      const pug = convert(html, BODYLESS);
      expect(pug).toBe(expected);
      expect(visibleTextOf(renderPug(pug))).toBe(visibleTextOf(html));
    },
  );

  it("RULE-025 [5.3.7] 舊行為：文字開頭的空白在 inline 元素後被 trim 掉，render 後黏在一起", () => {
    const pug = reference("<p>Hello <a>link</a> world</p>", BODYLESS);
    expect(pug).toBe("p Hello \n  a link\n  | world\n");
    expect(textOf(renderPug(pug))).toBe("Hello linkworld");
  });

  it.each([
    ["<ul> <li>a</li> <li>b</li> </ul>", "ul\n  li a\n  li b\n"],
    ["<div><p>a</p> <p>b</p></div>", "div\n  p a\n  p b\n"],
    ["<p> <b>a</b></p>", "p\n  b a\n"],
    ["<p><b>a</b> </p>", "p\n  b a\n"],
    ["<div><b>a</b> <p>b</p></div>", "div\n  b a\n  p b\n"],
    ["<div>Hello <p>x</p> world</div>", "div Hello \n  p x\n  | world\n"],
    ["<p>a<br>\n  b</p>", "p a\n  br\n  | b\n"],
  ])(
    "RULE-025 F2 #98 [6.0] html parser：block 元素旁、元素開頭結尾的空白仍然拿掉：%j",
    (html, expected) => {
      expect(convert(html, BODYLESS)).toBe(expected);
    },
  );

  it("RULE-025 F2 #98 [6.0] html parser：5.3.7 已經輸出 `| ` 的地方（兩個以上換行，#81）不變", () => {
    const html = "<ul>\n\n<li>a</li></ul>";
    expect(convert(html, BODYLESS)).toBe(reference(html, BODYLESS));
  });

  it("RULE-025 F2 #98 [6.0] vue parser：condense 之後還在的空白節點輸出 `| `", () => {
    const options = { bodyLess: true, parser: "vue" } as const;
    expect(convert("<p><b>a</b> <i>b</i></p>", options)).toBe(
      "p\n  b a\n  | \n  i b\n",
    );
    expect(convert("<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>", options)).toBe(
      "ul\n  li a\n  li b\n",
    );
    // Vue 自己 render 時也留著這個空白（只有空格、沒有換行），這裡照 Vue 的決定輸出
    expect(convert("<ul> <li>a</li> <li>b</li> </ul>", options)).toBe(
      "ul\n  li a\n  | \n  li b\n",
    );
  });

  it("RULE-025 F2 #98 [6.0] vue parser：逐行 trim 拿掉的空白，旁邊是 inline 元素時補回一個", () => {
    const options = { bodyLess: true, parser: "vue" } as const;
    expect(reference("<p>Hello <a>link</a> world</p>", options)).toBe(
      "p Hello\n  a link\n  | world\n",
    );
    expect(convert("<p>Hello <a>link</a> world</p>", options)).toBe(
      "p Hello \n  a link\n  |  world\n",
    );
    expect(convert("<div>Hello <p>x</p></div>", options)).toBe(
      "div Hello\n  p x\n",
    );
  });

  // inline 元素裡第一段文字的開頭、最後一段文字的結尾：元素外面緊接 inline 內容時，這個空白會顯示
  const edges = [
    ["vue", "<p>a<code> b</code></p>", "p a\n  code  b\n"],
    ["vue", "<p><code>a </code>b</p>", "p\n  code a \n  | b\n"],
    [
      "html",
      "<p>a<code>\n  b\n</code>c</p>",
      "p a\n  code\n    |  b \n  | c\n",
    ],
    [
      "html",
      "<p>a<span><b>x</b> </span>b</p>",
      "p a\n  span\n    b x\n    | \n  | b\n",
    ],
  ] as const;

  it.each(edges)(
    "RULE-025 F2 #98 [6.0] parser=%s：inline 元素內側的空白，外面緊接 inline 內容時保留：%j",
    (parser, html, expected) => {
      const pug = convert(html, { bodyLess: true, parser });
      expect(pug).toBe(expected);
      expect(visibleTextOf(renderPug(pug))).toBe(visibleTextOf(html));
    },
  );

  it.each([
    ["vue", "<div><span> x </span></div>", "div\n  span x\n"],
    ["html", "<div><code>\n  b\n</code></div>", "div\n  code\n    | b\n"],
    ["vue", "<p>a<div> b</div></p>", "p a\n  div b\n"],
  ] as const)(
    "RULE-025 F2 #98 [6.0] parser=%s：外面沒有 inline 內容、或元素是 block 時照舊拿掉：%j",
    (parser, html, expected) => {
      expect(convert(html, { bodyLess: true, parser })).toBe(expected);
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

  it.each(verbatim)(
    "RULE-027 F1 #99 [6.0] html parser：%s 的文字 render 後與原文相同",
    (tag, html) => {
      const rendered = renderPug(convert(html, BODYLESS));
      expect(textOfFirst(rendered, tag)).toBe(textOfFirst(html, tag));
    },
  );

  it("RULE-027 F1 #99 [6.0] vue parser：pre 的文字 render 後與原文相同", () => {
    const html = verbatim[0][1];
    const rendered = renderPug(
      convert(html, { bodyLess: true, parser: "vue" }),
    );
    expect(textOfFirst(rendered, "pre")).toBe(textOfFirst(html, "pre"));
  });

  it("RULE-027 [5.3.7] 舊行為：多行文字逐行 trim 時連 NBSP 一起拿掉", () => {
    expect(reference("<p>\n a \nb</p>", BODYLESS)).toBe("p\n  | a\n  | b\n");
  });

  it("RULE-027 F1 #99 [6.0] trim 只去 ASCII 空白，NBSP 是內容", () => {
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
