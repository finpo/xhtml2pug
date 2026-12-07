import { convert } from "../main";

/**
 * html parser：結束標籤裡的 CR、LS、PS（#74）。
 *
 * hyntax 取結束標籤名稱的 regex 用 . 比對，不含 CR、LS、PS，結束標籤裡有這些字就丟
 * 「Unable to parse close tag name」。Prettier 格式化 HTML 時會產生 </span\n> 這種寫法，
 * 檔案用 CRLF 存就會碰到。
 *
 * 用 String.fromCharCode 組字串：原始碼裡寫成真正的字元容易在編輯時被轉換，ESLint 也不允許。
 */
const CR = String.fromCharCode(13);
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

const toPug = (html: string) => convert(html, { bodyLess: true }).trimEnd();

test.each([
  [`<div>a</div${CR}\n>`, `div a`],
  [`<div>a</div${CR}>`, `div a`],
  [`<span${CR}\n  >a</span${CR}\n>`, `span a`],
  [`<ul>${CR}\n<li>a</li${CR}\n>${CR}\n</ul${CR}\n>`, `ul\n  li a`],
  // LS、PS 瀏覽器會當成名稱的一部分，實際 HTML 幾乎不會出現；照 hyntax trim 名稱的做法當成空白
  [`<p>a</p${LS}>`, `p a`],
  [`<p>a</p${PS}>`, `p a`],
  [`<p>a</p ${LS} >`, `p a`],
])("結束標籤裡有 CR / LS / PS：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("屬性值裡的 CR 不受影響（刻意原樣保留，render 後一字不差）", () => {
  expect(toPug(`<p title="a${CR}\nb">x</p${CR}\n>`)).toBe(
    "p(title=`a\\r\nb`) x",
  );
});
