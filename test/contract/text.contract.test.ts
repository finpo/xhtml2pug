// 驗收測試：src/emit/text.ts（RULE-024、026、028；escapeInterpolation 的 SEC-001、SEC-002）。
// 慣例見 options.contract.test.ts 開頭。
import { describe, expect, it } from "vitest";

import { DOCTYPE_LINE, escapeInterpolation } from "../../src/emit/text.ts";
import { convert } from "../../src/index.ts";
import { textOf } from "../helpers/html.ts";
import { reference } from "../helpers/reference.ts";
import { renderPug, renderWithFlag } from "../helpers/render.ts";

const BODYLESS = { bodyLess: true } as const;

/** 空白的排版差異不算 */
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** 去掉頭尾的空白行與共同縮排（以縮排的字元數計），中間的空白行當成空行 */
const dedent = (text: string): string[] => {
  const all = text.replace(/^\n+|\s+$/g, "").split("\n");
  const indent = Math.min(
    ...all
      .filter((l) => l.trim() !== "")
      .map((l) => /^[ \t]*/.exec(l)![0].length),
  );
  return all.map((l) => (l.trim() === "" ? "" : l.slice(indent)));
};

describe("RULE-024: script、style 與註解以區塊原樣輸出（6.0：script / style 保留相對縮排）", () => {
  const style =
    "<div><style>\n  body {\n    padding-top: 50px;\n  }\n</style></div>";

  it("RULE-024 [5.3.7] 舊行為：每行去掉開頭空白，相對縮排消失", () => {
    expect(reference(style, BODYLESS)).toBe(
      "div\n  style.\n    body {\n    padding-top: 50px;\n    }\n",
    );
  });

  const unchanged = [
    ['<script src="a.js"></script>', 'script(src="a.js")\n'],
    ["<!-- note -->", "// note\n"],
  ] as const;

  it.each(unchanged)("RULE-024 [5.3.7] %j", (html, expected) => {
    expect(reference(html, BODYLESS)).toBe(expected);
  });

  it.each(unchanged)("RULE-024 [6.0] %j", (html, expected) => {
    expect(convert(html, BODYLESS)).toBe(expected);
  });

  it.each(["html", "vue"] as const)(
    "RULE-024 F3 [6.0] parser=%s：style 只去掉共同縮排，保留相對縮排",
    (parser) => {
      expect(convert(style, { bodyLess: true, parser })).toBe(
        "div\n  style.\n    body {\n      padding-top: 50px;\n    }\n",
      );
    },
  );

  it("RULE-024 F3 [6.0] script render 後的內容與原文的相對縮排相同", () => {
    const html = "<script>\n    if (a) {\n      go();\n    }\n</script>";
    const rendered = renderPug(convert(html, BODYLESS));
    expect(textOf(rendered).trim()).toBe("if (a) {\n  go();\n}");
  });

  // 內容緊接在標籤後面時，第一行沒有縮排，共同縮排是空的：每一行照原文
  it.each([
    "<script>if (a) {\n    go();\n  }</script>",
    "<script>\n\tif (a) {\n\t\tgo();\n\n\t}\n</script>",
    "<style>\n    a { x: 1 }\n  b { y: 2 }\n</style>",
  ])(
    "RULE-024 F3 [6.0] render 後的內容只差在頭尾的空白行與共同縮排：%j",
    (html) => {
      for (const parser of ["html", "vue"] as const) {
        const rendered = renderPug(convert(html, { bodyLess: true, parser }));
        expect(dedent(textOf(rendered)), parser).toEqual(dedent(textOf(html)));
      }
    },
  );

  it("RULE-024 F3 [6.0] 只有空白的 script 輸出成沒有內容的標籤", () => {
    expect(convert("<script> \n </script>", BODYLESS)).toBe("script\n");
  });
});

describe("RULE-026: doctype 一律輸出成 HTML5", () => {
  const html =
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">';

  it("RULE-026 [5.3.7] public 與 system identifier 全部捨棄", () => {
    expect(reference(html, BODYLESS)).toBe("doctype html\n");
  });

  it("RULE-026 [6.0] doctype 的輸出行固定是 `doctype html`", () => {
    expect(DOCTYPE_LINE).toBe("doctype html");
  });

  it("RULE-026 [6.0] public 與 system identifier 全部捨棄", () => {
    expect(convert(html, BODYLESS)).toBe("doctype html\n");
  });
});

describe("RULE-028: 文字中的 Pug 插值（6.0：escapeInterpolation，預設 false）", () => {
  const html = "<p>Hello #{user.name}</p>";

  it("RULE-028 [5.3.7] 刻意不跳脫：render 時 #{user.name} 被求值", () => {
    const pug = reference(html, BODYLESS);
    expect(pug).toBe("p Hello #{user.name}\n");
    expect(renderPug(pug, { user: { name: "Ann" } })).toBe("<p>Hello Ann</p>");
  });

  it.each([
    "<p>#{flag()}</p>",
    "<script>#{flag()}</script>",
    // 只有一行內容的註解會寫成單行 `// x`（不插值），所以放兩行
    "<!--\na\n#{flag()}\n-->",
  ])(
    "RULE-028 SEC-001 [5.3.7] 舊行為：文字、script、多行註解裡的 flag() 會被執行：%j",
    (input) => {
      expect(renderWithFlag(reference(input, BODYLESS)).flagCalls).toBe(1);
    },
  );

  it("RULE-028 [6.0] 預設（escapeInterpolation=false）與 5.3.7 相同", () => {
    expect(convert(html, BODYLESS)).toBe("p Hello #{user.name}\n");
  });

  it("RULE-028 [6.0] escapeInterpolation=true：輸出跳脫，render 成字面文字", () => {
    const pug = convert(html, { bodyLess: true, escapeInterpolation: true });
    expect(pug).toBe("p Hello \\#{user.name}\n");
    expect(renderPug(pug)).toBe("<p>Hello #{user.name}</p>");
  });

  it("RULE-028 [6.0] escapeInterpolation()：`#{`、`!{`、`#[` 前面各補一個 `\\`", () => {
    expect(escapeInterpolation("a #{b} !{c} #[d] \\#{e} #x {y}")).toBe(
      "a \\#{b} \\!{c} \\#[d] \\\\#{e} #x {y}",
    );
  });

  // SEC-002：涵蓋 `<!-->`、`<!--->`、`--!>` 這類註解寫法；單行註解不跳脫也不會插值（§7）。
  // `<!-->`、`<!--->`、`--!>` 在 vue parser 是語法錯誤（丟 ConvertError），只測 html parser
  const BOTH = ["html", "vue"] as const;
  const HTML_ONLY = ["html"] as const;
  const attacks = [
    ["文字", "<p>#{flag()} !{flag()} #[b(onclick=flag()) x]</p>", BOTH],
    ["| 行", "<p>a\n#{flag()}\n!{flag()}</p>", BOTH],
    ["script 區塊", "<script>\n#{flag()}\n</script>", BOTH],
    ["style 區塊", "<style>\n#{flag()}\n</style>", BOTH],
    ["多行註解", "<!--\n#{flag()}\n!{flag()}\n-->", BOTH],
    ["單行註解 --!>", "<!-- #{flag()} --!><p>a</p>", HTML_ONLY],
    ["空註解 <!-->", "<!-->#{flag()}", HTML_ONLY],
    ["空註解 <!--->", "<!--->#{flag()}", HTML_ONLY],
    ["textarea", "<textarea>#{flag()}</textarea>", BOTH],
    ["原文已有反斜線", "<p>\\#{flag()}</p>", BOTH],
  ] as const;

  it.each(attacks)(
    "RULE-028 SEC-001 SEC-002 [6.0] escapeInterpolation=true 時 flag() 一次也不被呼叫：%s",
    (_name, input, parsers) => {
      for (const parser of parsers) {
        const pug = convert(input, {
          bodyLess: true,
          parser,
          escapeInterpolation: true,
        });
        const { html: rendered, flagCalls } = renderWithFlag(pug);
        expect(flagCalls).toBe(0);
        // 內容不變（§7 的驗收）：render 後的文字與原文相同（空白的排版差異不算）
        expect(squash(textOf(rendered))).toBe(squash(textOf(input)));
      }
    },
  );
});
