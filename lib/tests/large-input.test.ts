import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * 同一層節點很多的大檔案要在線性時間內轉完（#76）。
 *
 * 原本轉換 AST 與輸出 Pug 時都在 reduce 裡用 acc.concat(...) 累積結果，每加一個節點就複製
 * 一次整個陣列：4 萬個同層節點要 10～19 秒（2 倍節點、約 5 倍時間）。修正後約 1 秒以內，
 * 上限留 5 秒給較慢的 CI。
 */
const N = 40_000;
const siblings = "<i>x</i>".repeat(N);

jest.setTimeout(120_000);

test.each<[PublicOptions["parser"], string, string]>([
  ["html", "同層", siblings],
  ["html", "包在 div 裡", `<div>${siblings}</div>`],
  ["vue", "同層", siblings],
  ["vue", "包在 div 裡", `<div>${siblings}</div>`],
])("%s parser：%s的 4 萬個節點在 5 秒內轉完", (parser, _, html) => {
  const start = performance.now();
  const pug = convert(html, { bodyLess: true, parser });
  const elapsed = performance.now() - start;

  expect(pug.trimEnd().split("\n")).toHaveLength(
    html.startsWith("<div>") ? N + 1 : N,
  );
  expect(elapsed).toBeLessThan(5_000);
});
