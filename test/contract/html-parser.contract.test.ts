// 驗收測試：src/html/*（RULE-004、015、030、031）。慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { parseHtml } from "../../src/html/parse.ts";
import { tokenize } from "../../src/html/tokenizer.ts";
import { convert } from "../../src/index.ts";
import { reference } from "../helpers/reference.ts";

const BODYLESS = { bodyLess: true } as const;
const DECODE = { decodeAttributes: true } as const;

describe("RULE-004: HTML 註解結尾依瀏覽器規範判定", () => {
  const html = "<!--- x ---><p>a</p>";
  const expected = "// - x -\np a\n";

  it("RULE-004 [5.3.7] `<!--- x --->` 的內容是 `- x -`，後面的 p 不被吞進註解", () => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it("RULE-004 [6.0] 同上", () => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it("RULE-004 [6.0] tokenizer 送出內容為 `- x -` 的註解，接著是 p 的開始標籤", () => {
    const tokens = tokenize(html);
    expect(tokens[0]).toMatchObject({ type: "comment", value: "- x -" });
    expect(tokens[1]).toMatchObject({ type: "open-tag-start", value: "p" });
  });

  // §4.2：`<!-->`、`<!--->` 是空註解；`--!>` 也結束註解；到文件結尾都沒結束時，內容延伸到結尾，
  // 但去掉最後的 `-`、`--`、`--!`
  const endings = [
    "<!-->",
    "<!--->",
    "<!-- a --!><p>b</p>",
    "<!-- a",
    "<!-- a -",
    "<!-- a --",
    "<!-- a --!",
  ];

  it.each(endings)("RULE-004 [5.3.7] 註解結尾：%j", (input) => {
    expect(reference(input, BODYLESS)).toMatch(/^\/\/ /);
  });

  it.each(endings)("RULE-004 [6.0] 註解結尾與 5.3.7 相同：%j", (input) => {
    expect(convert(input, BODYLESS)).toBe(reference(input, BODYLESS));
  });
});

describe("RULE-015: 只在 data context 辨識註解（6.0：`<!x>`、`<?x>`、`<![CDATA[` 是 bogus comment）", () => {
  const scriptHtml = '<script>var s = "<!--";</script><p>a</p>';
  const scriptExpected = 'script.\n  var s = "<!--";\np a\n';

  it("RULE-015 [5.3.7] script 裡的 `<!--` 是內容，後面的 p 仍是元素", () => {
    expect(reference(scriptHtml, BODYLESS)).toBe(scriptExpected);
  });

  it("RULE-015 [6.0] 同上", () => {
    expect(convert(scriptHtml, BODYLESS)).toBe(scriptExpected);
  });

  const bogus = [
    ['<?xml version="1.0"?><p>a</p>', '// ?xml version="1.0"?\np a\n'],
    ["<!x><p>a</p>", "// x\np a\n"],
    ["<![CDATA[x]]><p>a</p>", "// [CDATA[x]]\np a\n"],
  ] as const;

  it("RULE-015 [5.3.7] 舊行為：`<?x>`、`<!x>`、`<![CDATA[` 被當成文字（SEC-005）", () => {
    expect(reference(bogus[0][0], BODYLESS)).toBe(
      "| &lt;?xml version=&quot;1.0&quot;?&gt;\np a\n",
    );
    expect(reference(bogus[1][0], BODYLESS)).toBe("| &lt;!x&gt;\np a\n");
    expect(reference(bogus[2][0], BODYLESS)).toBe(
      "| &lt;![CDATA[x]]&gt;\np a\n",
    );
  });

  it.fails.each(bogus)(
    "RULE-015 SEC-005 [6.0] bogus comment：%j",
    (input, expected) => {
      expect(convert(input, BODYLESS)).toBe(expected);
    },
  );

  it.fails(
    "RULE-015 SEC-005 [6.0] XHTML 檔案的 `<?xml …?>` 變成註解，doctype 回到 html 外面",
    () => {
      expect(convert('<?xml version="1.0"?>\n<!DOCTYPE html><p>a</p>')).toBe(
        '// ?xml version="1.0"?\ndoctype html\nhtml\n  body\n    p a\n',
      );
    },
  );
});

describe("RULE-030: HTML 節點類型對應與內容保留", () => {
  const html =
    "<!DOCTYPE html><p>Hi &amp; bye</p><script>if(a<b){}</script><!-- c -->";
  const expected = "doctype html\np Hi &amp; bye\nscript.\n  if(a<b){}\n// c\n";

  it("RULE-030 [5.3.7] doctype、p、script、註解依輸入順序輸出", () => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it("RULE-030 [6.0] 同上", () => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it("RULE-030 [6.0] 建成 Doctype、Element、RawText、Comment；文字的 entity 不解碼", () => {
    const doc = parseHtml(html, DECODE);
    expect(doc.attrNamesCaseInsensitive).toBe(true);
    expect(doc.children).toEqual([
      { kind: "doctype", attrs: expect.any(Array) },
      {
        kind: "element",
        name: "p",
        attrs: [],
        children: [{ kind: "text", value: "Hi &amp; bye" }],
      },
      { kind: "raw", name: "script", attrs: [], value: "if(a<b){}" },
      { kind: "comment", value: " c " },
    ]);
  });

  it("RULE-030 [6.0] 結束標籤不關閉祖先；被忽略的結束標籤兩側是兩個 Text（§4.3）", () => {
    const doc = parseHtml("<p>a</x>b</p>", DECODE);
    expect(doc.children).toEqual([
      {
        kind: "element",
        name: "p",
        attrs: [],
        children: [
          { kind: "text", value: "a" },
          { kind: "text", value: "b" },
        ],
      },
    ]);
    expect(convert("<p>a</x>b</p>", BODYLESS)).toBe(
      reference("<p>a</x>b</p>", BODYLESS),
    );
  });
});

describe("RULE-031: 標籤內的 CR 正規化（6.0：只有 ASCII 空白是分隔）", () => {
  const crlf = "<input\r\n  type=text\r\n  checked\r\n  required\r\n/>";
  const lf = "<input\n  type=text\n  checked\n  required\n/>";
  const expected = 'input(type="text", checked, required)\n';

  it("RULE-031 [5.3.7] CRLF 與 LF 的輸出相同", () => {
    expect(reference(crlf, BODYLESS)).toBe(expected);
    expect(reference(lf, BODYLESS)).toBe(expected);
  });

  it("RULE-031 [6.0] CRLF 與 LF 的輸出相同", () => {
    expect(convert(crlf, BODYLESS)).toBe(expected);
    expect(convert(lf, BODYLESS)).toBe(expected);
  });

  it("RULE-031 [5.3.7] 舊行為：LS 結束標籤名稱（`<p\\u2028x>` 的名稱是 p）", () => {
    expect(reference("<p x>t</p>", BODYLESS)).toBe("p t\n");
  });

  it.fails("RULE-031 SEC-004 [6.0] LS、PS 屬於標籤與屬性名稱", () => {
    const tag = parseHtml("<p x>t</p x>", DECODE);
    expect(tag.children[0]).toMatchObject({ kind: "element", name: "p x" });

    const attr = parseHtml('<p a b="1">t</p>', DECODE);
    expect(attr.children[0]).toMatchObject({
      kind: "element",
      name: "p",
      attrs: [{ name: "a b", value: "1" }],
    });
  });
});
