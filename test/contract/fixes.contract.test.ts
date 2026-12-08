// 驗收測試：§5 另列的新驗收條件與 Phase 4 的修正項目（REIMAGINED_ARCHITECTURE.md §8）。
// - SEC-003、004、007、010 的安全修正（F4）：用 parse5 解析原 HTML 與 render 後的 HTML，比對元素結構
// - SEC-006、007、009（C-13）：線性時間、深層巢狀不會堆疊溢位
// - F7：合法 HTML 的資料遺失；F8（SEC-012）：`!=` 模式也把 `<`、`>` 寫成 `&lt;`、`&gt;`
// SEC-005 在 html-parser.contract.test.ts（RULE-015），escapeInterpolation（SEC-001、002）在
// text.contract.test.ts（RULE-028）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { convert } from "../../src/index.ts";
import { elementsOf } from "../helpers/html.ts";
import { reference } from "../helpers/reference.ts";
import { renderPug } from "../helpers/render.ts";

const BODYLESS = { bodyLess: true } as const;

/** render 後瀏覽器（parse5）看到的元素結構；要與 elementsOf(原 HTML) 相同 */
function renderedElements(pug: string): ReturnType<typeof elementsOf> {
  return elementsOf(renderPug(pug));
}

describe("F4：結束標籤與標籤名稱照瀏覽器規則（M1、SEC-003、SEC-004）", () => {
  // `</` 後面不是 ASCII 字母時不是結束標籤：七種 raw text / RCDATA 元素的內容延續到真正的結束標籤
  const elements = [
    "textarea",
    "title",
    "xmp",
    "iframe",
    "noembed",
    "noframes",
    "noscript",
  ];

  it("M1 [5.3.7] 舊行為：`</ textarea>` 關閉 textarea，後面的內容變成元素（mXSS）", () => {
    const html = "<textarea>a</ textarea><p>b</p>";
    expect(elementsOf(renderPug(reference(html, BODYLESS)))).not.toEqual(
      elementsOf(html),
    );
  });

  it.each(elements)(
    "M1 F4 [6.0] `</ %s>` 不結束元素，結構與瀏覽器相同",
    (tag) => {
      const html = `<${tag}>a</ ${tag}><p>b</p></${tag}><i>c</i>`;
      expect(renderedElements(convert(html, BODYLESS))).toEqual(
        elementsOf(html),
      );
    },
  );

  it("SEC-003 [5.3.7] 舊行為：`</script\\u00a0>` 結束 script", () => {
    const html = "<script>a</script ><p>b</p>";
    expect(reference(html, BODYLESS)).toBe("script.\n  a\np b\n");
  });

  it.each(["script", "style", "textarea", "title"])(
    "SEC-003 F4 [6.0] `</%s` 後面接 NBSP 不是結束標籤（只認 ASCII 空白）",
    (tag) => {
      const html = `<${tag}>a</${tag} ><p>b</p></${tag}><i>c</i>`;
      expect(renderedElements(convert(html, BODYLESS))).toEqual(
        elementsOf(html),
      );
    },
  );

  it("SEC-004 [5.3.7] 舊行為：`<script\\u00a0x>` 被當成 script", () => {
    expect(reference("<script x>a</script>", BODYLESS)).toBe("script.\n  a\n");
  });

  it.each(["<script x>a</script>", "<a b>t</a b>"])(
    "SEC-004 F4 [6.0] 標籤名稱只在 ASCII 空白、/、> 結束：%j",
    (html) => {
      expect(renderedElements(convert(html, BODYLESS))).toEqual(
        elementsOf(html),
      );
    },
  );

  it.each(["</>", "</ >", "</1>", "</#x>"])(
    "F4 [6.0] `</` 加非字母照瀏覽器規則（bogus comment 或忽略）：%j",
    (end) => {
      const html = `<p>a${end}b</p>`;
      expect(renderedElements(convert(html, BODYLESS))).toEqual(
        elementsOf(html),
      );
    },
  );
});

describe("SEC-010：查表不經過物件原型", () => {
  const names = ["constructor", "__proto__", "hasOwnProperty", "toString"];

  it("SEC-010 [5.3.7] 舊行為：<constructor>、<__proto__> 丟 TypeError", () => {
    expect(() => reference("<constructor>x</constructor>", BODYLESS)).toThrow(
      TypeError,
    );
    expect(() => reference("<__proto__>x</__proto__>", BODYLESS)).toThrow(
      TypeError,
    );
  });

  it.each(names)("SEC-010 [6.0] <%s> 照常轉換", (name) => {
    const html = `<div><${name} ${name}="1">x</${name}></div>`;
    expect(renderedElements(convert(html, BODYLESS))).toEqual(elementsOf(html));
  });
});

describe("C-13：線性時間與深層巢狀（SEC-006、SEC-007、SEC-009）", () => {
  const SIZE = 200_000;
  // 線性的實作在這個大小只要幾十 ms；5.3.7 的 raw text 案例是平方時間（2 萬字元 66 ms，20 萬約 6.6 秒）
  const BUDGET_MS = 1_000;
  const inputs = [
    ["沒寫完的 raw text 結束標籤", `<script></${"a".repeat(SIZE)}`],
    ["沒寫完的結束標籤（RCDATA）", `<textarea></${"a".repeat(SIZE)}`],
    ["連續 CR", `<p>${"a\r".repeat(SIZE / 2)}</p>`],
    ["大量註解", "<!---->".repeat(SIZE / 7)],
    ["同層大量節點", "<i></i>".repeat(SIZE / 7)],
    // #105：只有空白的文字與略過的節點交錯時，找兩側最近的內容不能每個位置各自往外掃
    ["空白與註解交錯", `<p>a${" <!---->".repeat(SIZE / 8)} b</p>`],
    ["最上層的空白與註解交錯", `a${" <!---->".repeat(SIZE / 8)} b`],
    [
      "空白與 template 交錯",
      `<p>a${" <template></template>".repeat(SIZE / 22)} b</p>`,
    ],
    [
      "空白與 script 交錯",
      `<p>a${" <script></script>".repeat(SIZE / 18)} b</p>`,
    ],
  ] as const;

  it.each(inputs)(
    `SEC-006 SEC-007 [6.0] %s：${SIZE} 字元在 ${BUDGET_MS} ms 內轉換完`,
    (_name, html) => {
      for (const parser of ["html", "vue"] as const) {
        if (parser === "vue" && !html.startsWith("<p>")) continue;
        const start = performance.now();
        convert(html, { bodyLess: true, parser });
        expect(performance.now() - start).toBeLessThan(BUDGET_MS);
      }
    },
  );

  it("SEC-009 [5.3.7] 舊行為：約 5000 層巢狀時丟 RangeError", () => {
    expect(() => reference("<div>".repeat(5_000), BODYLESS)).toThrow(
      RangeError,
    );
  });

  it.each(["html", "vue"] as const)(
    "SEC-009 [6.0] parser=%s：10000 層巢狀不會堆疊溢位",
    (parser) => {
      const depth = 10_000;
      const html = `${"<div>".repeat(depth)}x${"</div>".repeat(depth)}`;
      const pug = convert(html, { bodyLess: true, parser });
      expect(pug.split("\n").filter(Boolean)).toHaveLength(depth);
    },
  );
});

describe("F7：合法 HTML 的資料遺失（Checkpoint 2：修）", () => {
  const cases = [
    ["未加引號的值可以含 /", "<a href=/path/x>t</a>", 'a(href="/path/x") t\n'],
    [
      "標籤裡多餘的 / 略過，後面的屬性照讀",
      '<input type="checkbox" / checked>',
      'input(type="checkbox", checked)\n',
    ],
    [
      "script 內容裡的 </x 不再被吃掉",
      "<script>if(a</b) x()</script>",
      "script.\n  if(a</b) x()\n",
    ],
  ] as const;

  it("F7 [5.3.7] 舊行為：資料遺失", () => {
    expect(reference(cases[0][1], BODYLESS)).toBe("a(href) t\n");
    expect(reference(cases[1][1], BODYLESS)).toBe('input(type="checkbox")\n');
    expect(reference(cases[2][1], BODYLESS)).toBe("script.\n  if(a\n");
  });

  it.each(cases)("F7 [6.0] %s", (_name, html, expected) => {
    expect(convert(html, BODYLESS)).toBe(expected);
    expect(renderedElements(expected)).toEqual(elementsOf(html));
  });
});

describe("F8（SEC-012）：unescapedAttributes 的 `!=` 也把 `<`、`>` 寫成 `&lt;`、`&gt;`", () => {
  const html = '<p title="a<b>c"></p>';
  const options = { bodyLess: true, unescapedAttributes: true } as const;

  it("SEC-012 [5.3.7] 舊行為：`<`、`>` 原樣寫進 `!=`", () => {
    expect(reference(html, options)).toBe('p(title!="a<b>c")\n');
  });

  it("SEC-012 F8 [6.0] `<`、`>` 寫成 `&lt;`、`&gt;`，render 後屬性值不變", () => {
    const pug = convert(html, options);
    expect(pug).toBe('p(title!="a&lt;b&gt;c")\n');
    expect(renderedElements(pug)).toEqual(elementsOf(html));
  });
});
