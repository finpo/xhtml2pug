import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * 同一層節點很多、輸出很長的大檔案（#76）。
 *
 * 原本轉換 AST 與輸出 Pug 時都在 reduce 裡用 acc.concat(...) 累積結果，每加一個節點就複製
 * 一次整個陣列：4 萬個同層節點要 10～19 秒（2 倍節點、約 5 倍時間）。修正後約 0.2 秒；門檻
 * 3 秒，平方時間的版本在較快的機器上也會超過。
 *
 * 測試函式是同步的，Jest 的 timeout 不會中斷它，不需要調整。
 */
const N = 40_000;
const siblings = "<i>x</i>".repeat(N);

test.each<[PublicOptions["parser"], string, string, number]>([
  ["html", "同層", siblings, N],
  ["html", "包在 div 裡", `<div>${siblings}</div>`, N + 1],
  ["vue", "同層", siblings, N],
  ["vue", "包在 div 裡", `<div>${siblings}</div>`, N + 1],
])("%s parser：%s的 4 萬個節點在 3 秒內轉完", (parser, _, html, lines) => {
  const start = performance.now();
  const pug = convert(html, { bodyLess: true, parser });
  const elapsed = performance.now() - start;

  expect(pug.trimEnd().split("\n")).toHaveLength(lines);
  expect(elapsed).toBeLessThan(3_000);
});

test("輸出十幾萬行也不丟 RangeError", () => {
  // 原本 concat(...deepCompile(children)) 把整棵子樹的每一行展開成函式參數，超過參數上限
  // （約 12～16 萬行）就丟 RangeError。預設選項會把全部內容包進 html > body，所以整份輸出
  // 超過上限的文件一定會碰到。每層只有 400 個兄弟節點，避開平方時間
  const group = `<p>${"<i>x</i>".repeat(400)}</p>`;
  const pug = convert(`<div>${group.repeat(400)}</div>`, { bodyLess: true });

  expect(pug.trimEnd().split("\n")).toHaveLength(1 + 400 + 400 * 400);
});
