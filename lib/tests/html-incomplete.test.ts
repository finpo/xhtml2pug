import { convert } from "../main";

/**
 * html parser 遇到不完整的輸入不丟例外（#67）。
 *
 * hyntax 遇到輸入在註解、標籤中間結束時，會丟掉沒處理完的部分，產生的節點也少了欄位
 * （沒結束的註解沒有 value、只剩 </ 時 document 沒有 children），原本讀這些欄位就丟
 * TypeError。使用者只是少打一個 --> 就看到看不懂的錯誤。
 */
const toPug = (html: string) =>
  convert(html, { bodyLess: true, parser: "html" }).trimEnd();

test.each([
  // 沒結束的註解照瀏覽器的做法一路延伸到結尾（hyntax 丟掉的內容從原始字串補回）
  [`<!--`, `//`],
  [`<p>hi</p><!-- note`, `p hi\n// note`],
  [`<p>hi</p><!-- a\nb`, `p hi\n//\n  a\n  b`],
  // 結束的註解不受影響
  [`<!-- ok -->`, `// ok`],
  // 空字串：hyntax 同樣不給 children，API 直接 convert("") 原本也會丟例外
  [``, ``],
  // 只剩標籤開頭：瀏覽器也是直接丟掉
  [`</`, ``],
  [`<p`, ``],
  [`<p>a</`, `p a`],
])("不完整的輸入：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("任何位置截斷的 HTML 都不丟例外", () => {
  const html = `<!DOCTYPE html><html lang="en"><head><title>T</title><style>p{color:red}</style></head><body><!-- c --><div id="a" class="b c" data-x='1'><p>x &amp; y<br/>z</p><input disabled><script>var a = 1 < 2;</script></div></body></html>`;

  for (let i = 0; i <= html.length; i++) {
    expect(() => toPug(html.slice(0, i))).not.toThrow();
  }
});
