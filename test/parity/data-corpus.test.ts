// 比對工具的 data/ 語料：每份檔案 × 10 組選項 × 兩種 parser，與 5.3.7 逐案相同
// （REIMAGINED_ARCHITECTURE.md §4.4 第 1、4 點；Phase 1～3 的 exit criteria）。
// 還沒實作的用 it.fails 標成 expected-failure，實作後把 .fails 拿掉。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DATA_DIR } from "../helpers/paths.ts";
import { compareWithReference, OPTION_SETS, PARSERS } from "./parity.ts";

const files = readdirSync(DATA_DIR)
  .filter((f) => f.endsWith(".html"))
  .toSorted();

describe("parity：data/ 語料與 5.3.7 逐案相同", () => {
  it("data/ 的 html 檔案都在（41 份）", () => {
    expect(files).toHaveLength(41);
  });

  it.each(files)("PARITY [6.0] data/%s", (file) => {
    const html = readFileSync(path.join(DATA_DIR, file), "utf8");
    const differences = PARSERS.flatMap((parser) =>
      OPTION_SETS.map((options) =>
        compareWithReference(html, { ...options, parser }),
      ),
    ).filter((d) => d !== undefined);
    expect(differences).toEqual([]);
  });
});
