// 驗收測試：src/entities.ts（RULE-002、003、016）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { decodeAttributeValue, encodeText } from "../../src/entities.ts";
import { convert } from "../../src/index.ts";
import { attrsOfFirst } from "../helpers/html.ts";
import { reference } from "../helpers/reference.ts";
import { renderPug } from "../helpers/render.ts";

const BODYLESS = { bodyLess: true } as const;

describe("RULE-002: 文字內容的 HTML 實體編碼：保留既有的字元參照", () => {
  // `<Friends>` 在 HTML 裡會變成元素；`< ` 後面接空白才是文字，所以 convert 的案例用 `< Friends>`
  const html = "<p>Tom &amp; Jerry & < Friends> &copy 2024 &#x1F600; &foo;</p>";
  const expected =
    "p Tom &amp; Jerry &amp; &lt; Friends&gt; &copy 2024 &#x1F600; &amp;foo;\n";

  it("RULE-002 [5.3.7] 既有的參照照原樣保留，裸的 & < > 編碼，&foo; 當成裸 &", () => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it("RULE-002 [6.0] 同上", () => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it("RULE-002 [6.0] encodeText 的規格範例", () => {
    expect(
      encodeText("Tom &amp; Jerry & <Friends> &copy 2024 &#x1F600; &foo;"),
    ).toBe(
      "Tom &amp; Jerry &amp; &lt;Friends&gt; &copy 2024 &#x1F600; &amp;foo;",
    );
  });

  it("RULE-002 [6.0] encode=false 時文字原樣輸出，與 5.3.7 相同", () => {
    const options = { bodyLess: true, encode: false } as const;
    expect(convert("<p>a & b &amp; c</p>", options)).toBe(
      reference("<p>a & b &amp; c</p>", options),
    );
  });
});

describe("RULE-003: 超長數字字元參照（6.0：改用 entities 9 解碼，結果與 5.3.7 相同）", () => {
  const values = [
    `&#${"0".repeat(320)}65;`,
    `&#x${"0".repeat(320)}41;`,
    `&#${"9".repeat(40)};`,
    `&#x${"F".repeat(300)}`,
  ];
  const html = `<p title="${values.join("")}"></p>`;
  const expected = 'p(title="AA��")\n';

  it("RULE-003 [5.3.7] 解成 A、A、U+FFFD、U+FFFD，不丟 RangeError", () => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it("RULE-003 [6.0] 同上", () => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it("RULE-003 [6.0] decodeAttributeValue 逐一解碼", () => {
    expect(values.map(decodeAttributeValue)).toEqual(["A", "A", "�", "�"]);
  });

  // 表格驅動（審查意見 Minor 2）：數字參照的邊界、windows-1252 重新對應、屬性裡的 legacy 規則
  const boundaries = [
    "&#0;",
    "&#x110000;",
    "&#xD800;",
    "&#128;",
    "&#65",
    "&amp",
    "&ampx",
    "&amp=",
    "&notin;",
    "&notit;",
    "&#x;",
  ];

  it.each(boundaries)(
    "RULE-003 [6.0] 屬性值 %j 的解碼與 5.3.7 相同",
    (value) => {
      const input = `<p title="${value}"></p>`;
      expect(convert(input, BODYLESS)).toBe(reference(input, BODYLESS));
    },
  );
});

describe("RULE-016: 屬性值依 HTML 屬性規則解碼；選擇不跳脫輸出時保留原始字串", () => {
  const html = '<a :title="a &amp;&amp; b" href="?q=1&amp;r=2"></a>';
  const cases = [
    ["html", false, 'a(:title="a && b", href="?q=1&r=2")\n'],
    ["html", true, 'a(:title!="a &amp;&amp; b", href!="?q=1&amp;r=2")\n'],
    ["vue", false, 'a(:title="a && b", href="?q=1&r=2")\n'],
    ["vue", true, 'a(:title!="a &amp;&amp; b", href!="?q=1&amp;r=2")\n'],
  ] as const;

  it.each(cases)(
    "RULE-016 [5.3.7] parser=%s unescapedAttributes=%s",
    (parser, unescapedAttributes, expected) => {
      expect(
        reference(html, { bodyLess: true, parser, unescapedAttributes }),
      ).toBe(expected);
    },
  );

  it.each(cases)(
    "RULE-016 [6.0] parser=%s unescapedAttributes=%s",
    (parser, unescapedAttributes, expected) => {
      expect(
        convert(html, { bodyLess: true, parser, unescapedAttributes }),
      ).toBe(expected);
    },
  );

  it.each(cases)(
    "RULE-016 [5.3.7] render 後屬性與原 HTML 相同：parser=%s unescapedAttributes=%s",
    (parser, unescapedAttributes) => {
      const pug = reference(html, {
        bodyLess: true,
        parser,
        unescapedAttributes,
      });
      expect(attrsOfFirst(renderPug(pug), "a")).toEqual(
        attrsOfFirst(html, "a"),
      );
    },
  );

  it.each(cases)(
    "RULE-016 [6.0] render 後屬性與原 HTML 相同：parser=%s unescapedAttributes=%s",
    (parser, unescapedAttributes) => {
      const pug = convert(html, {
        bodyLess: true,
        parser,
        unescapedAttributes,
      });
      expect(attrsOfFirst(renderPug(pug), "a")).toEqual(
        attrsOfFirst(html, "a"),
      );
    },
  );
});
