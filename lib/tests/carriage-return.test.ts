import { convert } from "../main";

/**
 * html parser：標籤裡的 CR（#74）。
 *
 * hyntax 在標籤裡只把空白、LF、Tab 當成分隔，不認得 CR（瀏覽器解析前會把 CR 換成 LF）。CRLF
 * 換行的檔案（例如 Prettier 格式化後用 CRLF 存）裡：
 * - 結束標籤寫成 </span + CRLF + > 時丟「Unable to parse close tag name」（LS、PS 也會）
 * - 行尾的布林屬性變成「checked + CR」，被當成不合法的名稱丟掉；未加引號的值結尾多一個 CR
 *
 * 用 String.fromCharCode 組字串：原始碼裡寫成真正的字元容易在編輯時被轉換，ESLint 也不允許。
 */
const CR = String.fromCharCode(13);
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

const toPug = (html: string) => convert(html, { bodyLess: true }).trimEnd();

test.each([
  ["CRLF", `<div>a</div${CR}\n>`, `div a`],
  ["單獨的 CR", `<div>a</div${CR}>`, `div a`],
  ["Prettier 風格", `<span${CR}\n  >a</span${CR}\n>`, `span a`],
  ["巢狀", `<ul>${CR}\n<li>a</li${CR}\n>${CR}\n</ul${CR}\n>`, `ul\n  li a`],
  // 後面接兄弟節點：結束標籤要關到正確的元素，不只是不丟例外
  [
    "結束標籤後面還有內容",
    `<div><p>a</p${CR}\n>b</div${CR}\n>c`,
    `div\n  p a\n  | b\n| c`,
  ],
  // LS、PS 瀏覽器會當成名稱的一部分，實際 HTML 幾乎不會出現；照 hyntax trim 名稱的做法當成空白
  ["LS", `<div><p>a</p${LS}>b</div>`, `div\n  p a\n  | b`],
  ["PS", `<div><p>a</p${PS}>b</div>`, `div\n  p a\n  | b`],
  ["空白之間的 LS", `<p>a</p ${LS} >`, `p a`],
])("結束標籤裡的 %s", (_, html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  [
    "行尾的布林屬性與未加引號的值",
    `<input${CR}\n  type=text${CR}\n  checked${CR}\n  required${CR}\n/>`,
    `input(type="text", checked, required)`,
  ],
  [
    "加引號的值後面換行",
    `<a href="x"${CR}\n  title="t"${CR}\n>y</a>`,
    `a(href="x", title="t") y`,
  ],
  // = 前面換行：= 接到前面的名稱上，與 LF 換行、瀏覽器相同
  ["= 前面換行", `<a b ${CR}\n= "x">y</a>`, `a(b="x") y`],
  // 單獨的 CR 夾在屬性之間（名稱開頭的 CR）
  ["屬性之間單獨的 CR", `<div class="a"${CR}id="b">x</div>`, `#b.a x`],
])("開始標籤裡的 CRLF：%s", (_, html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("Prettier 風格的文件用 CRLF 存，輸出與 LF 相同", () => {
  const lf = [
    `<form`,
    `  class="f"`,
    `  action=/send`,
    `>`,
    `  <label`,
    `    >Name</label`,
    `  ><input`,
    `    type=text`,
    `    name=n`,
    `    required`,
    `    disabled`,
    `  /><input type="checkbox" checked /><button`,
    `    type="submit"`,
    `  >`,
    `    Send`,
    `  </button>`,
    `</form>`,
    ``,
  ].join("\n");

  expect(toPug(lf.split("\n").join(`${CR}\n`))).toBe(toPug(lf));
});

test("加引號的屬性值裡的 CR 不受影響（刻意原樣保留，render 後一字不差）", () => {
  expect(toPug(`<p title="a${CR}\nb">x</p${CR}\n>`)).toBe(
    "p(title=`a\\r\nb`) x",
  );
  // 結尾的 CR：只有未加引號的值才去掉結尾的 CR
  expect(toPug(`<p title="a${CR}">x</p>`)).toBe(`p(title="a\\r") x`);
});
