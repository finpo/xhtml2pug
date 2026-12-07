// 偏重特殊字元的 fuzz 與前綴截斷語料（REIMAGINED_ARCHITECTURE.md §4.4 第 2～4 點）：
// 用 npm alias 的 5.3.7 逐案比對。還沒實作的用 it.fails 標成 expected-failure。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { array, assert, constantFrom, property } from "fast-check";
import { describe, expect, it } from "vitest";

import { DATA_DIR } from "../helpers/paths.ts";
import { compareWithReference, PARSERS } from "./parity.ts";

/** §4.4 第 3 點：多用 `< / = " ' > ! - ?`、CR、FF、NBSP、LS、未加引號的值、多餘的結束標籤 */
const PIECES = [
  "<",
  "/",
  "=",
  '"',
  "'",
  ">",
  "!",
  "-",
  "?",
  "\r",
  "\r\n",
  "\f",
  " ",
  " ",
  " ",
  "\n",
  "\t",
  "<p",
  "<div",
  "<script",
  "<style",
  "<textarea",
  "<pre",
  "<!DOCTYPE",
  "</p>",
  "</div>",
  "</script>",
  "</ textarea>",
  "</x>",
  "</",
  "<!--",
  "-->",
  "--!>",
  "<!-->",
  "<?",
  "<![CDATA[",
  " a=b",
  " a='x'",
  ' a="x"',
  " href=/x/y",
  " class",
  " /",
  "x",
  "&amp;",
  "&",
  "#{",
  "text",
];

const htmlLike = array(constantFrom(...PIECES), { maxLength: 30 }).map(
  (parts) => parts.join(""),
);

describe("parity：fuzz 與前綴截斷", () => {
  it("PARITY [6.0] 偏重特殊字元的 fuzz（html parser）與 5.3.7 相同", () => {
    assert(
      property(htmlLike, (html) => {
        expect(compareWithReference(html, { bodyLess: true })).toBeUndefined();
      }),
      { numRuns: 2_000, seed: 20261207 },
    );
  });

  it("PARITY [6.0] data/ 每份檔案在每個位移截斷後與 5.3.7 相同（文件結尾行為）", () => {
    const files = readdirSync(DATA_DIR).filter((f) => f.endsWith(".html"));
    // 每份檔案最多取 300 個截斷位置（小檔每個位移都取），讓 CI 維持在幾分鐘內；
    // 每個位移都取的完整版在 analysis 的比對工具（tree-fuzz）跑過
    for (const file of files) {
      const html = readFileSync(path.join(DATA_DIR, file), "utf8");
      const step = Math.max(1, Math.ceil(html.length / 300));
      for (let end = 0; end <= html.length; end += step) {
        for (const parser of PARSERS) {
          expect(
            compareWithReference(html.slice(0, end), {
              bodyLess: true,
              parser,
            }),
            `${file} [0, ${end}) ${parser}`,
          ).toBeUndefined();
        }
      }
    }
  }, 600_000);
});
