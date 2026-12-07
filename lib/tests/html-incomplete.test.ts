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
  // 到結尾都沒結束時，瀏覽器不算最後的 -、--、--!
  [`<!-- a -`, `// a`],
  [`<!-- a --`, `// a`],
  [`<!-- a --!`, `// a`],
  // 結束的註解不受影響
  [`<!-- ok -->`, `// ok`],
  // 空字串：hyntax 同樣不給 children，API 直接 convert("") 原本也會丟例外
  [``, ``],
  // 只剩標籤開頭：hyntax 丟掉這段。瀏覽器對 <p、</p 也是丟掉；結尾只剩 </ 時瀏覽器會當成文字，
  // 這裡沿用 hyntax 的行為不補回
  [`</`, ``],
  [`<p`, ``],
  [`<p>a</`, `p a`],
])("不完整的輸入：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

// hyntax 認不出這些註解結尾，瀏覽器認得：原本會把後面的內容吞進註解（後面沒有 --> 時丟
// TypeError，有的話一路吞到那裡）。註解要照瀏覽器的位置結束，後面的元素回到原本的層級
test.each([
  // --> 前面的 - 個數讓 hyntax 判斷錯誤
  [`<!--- nav ---><p>a</p>`, `// - nav -\np a`],
  [`<!------ Footer ------><p>a</p>`, `// ---- Footer ----\np a`],
  [`<!-- a ----><p>b</p>`, `// a --\np b`],
  // 規範也接受的結尾
  [`<!-- a --!><p>b</p>`, `// a\np b`],
  // 空註解輸出 "// "（後面帶空格）是 compileComment 原本的行為，與 <!----> 相同
  [`<!--><p>a</p>`, `// \np a`],
  [`<!---><p>a</p>`, `// \np a`],
  // 巢狀：結束標籤要關到正確的元素
  [`<div><!--- x ---></div><p>after</p>`, `div\n  // - x -\np after`],
  // 後面有正常的註解時，原本會一路吞到它的 -->
  [`<!--- a ---><p>x</p><!-- b -->`, `// - a -\np x\n// b`],
  [`<!--- a ---><p>x</p><!--- b ---><p>y</p>`, `// - a -\np x\n// - b -\np y`],
  // 內容裡的 -- 不是結尾
  [`<!-- a -- b --><p>c</p>`, `// a -- b\np c`],
  // script、屬性值裡的 <!-- 不是註解，照常解析
  [
    `<script>var s = "<!--- x";</script><p>a</p>`,
    `script.\n  var s = "<!--- x";\np a`,
  ],
  [
    `<p title="<!--- x">a</p><!--- y ---><b>c</b>`,
    `p(title="<!--- x") a\n// - y -\nb c`,
  ],
])("註解照瀏覽器的位置結束：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("任何位置截斷的 HTML 都不丟例外", () => {
  const html = `<!DOCTYPE html><html lang="en"><head><title>T</title><style>p{color:red}</style></head><body><!-- c --><div id="a" class="b c" data-x='1'><p>x &amp; y<br/>z</p><input disabled><script>var a = 1 < 2;</script></div></body></html>`;

  for (let i = 0; i <= html.length; i++) {
    expect(() => toPug(html.slice(0, i))).not.toThrow();
  }
});

test("註解前面的內容很多時不丟例外", () => {
  // tokenizeHtml 每次解析到下一個 <!--，這一段的 token 很多（這裡約 25 萬個）時，
  // 用展開運算子 push(...tokens) 會超過函式參數的上限，丟 RangeError
  const html = "<i>x</i>".repeat(50_000) + "<!-- c -->";
  const pugSrc = toPug(html);

  expect(pugSrc.endsWith("i x\n// c")).toBe(true);
  expect(pugSrc.split("\n")).toHaveLength(50_001);
});
