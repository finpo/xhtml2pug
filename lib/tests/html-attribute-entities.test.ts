import { decodeHTMLAttribute } from "entities";
import pug from "pug";

import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * html parser 的屬性值照 HTML 規範解碼 entity（#64）。
 *
 * 原本把原始字串（含 entity）直接寫成 Pug 的屬性值，Pug render 時預設會再跳脫一次：
 * href="?a=1&amp;b=2" render 成 ?a=1&amp;amp;b=2，連結就壞了。
 * unescapedAttributes（!=）時 Pug 原樣輸出，原始字串本來就對，維持不變。
 */
type Options = Partial<PublicOptions>;

const toPug = (html: string, options: Options = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

// render 後的屬性值，照 HTML 規範解碼後要與原本的相同。這裡的輸入都很短，
// 直接用 decodeHTMLAttribute 當判斷基準不會碰到 entities 6 的溢位（#62）
const attrValue = (html: string, name: string) => {
  const match = html.match(new RegExp(`${name}="([^"]*)"`));
  if (!match) throw new Error(`找不到 ${name}：${html}`);
  return decodeHTMLAttribute(match[1]);
};

test.each([
  [`<a href="?a=1&amp;b=2">x</a>`, `a(href="?a=1&b=2") x`],
  [`<a title="&lt;b&gt; &copy; &#169;">x</a>`, `a(title="<b> © ©") x`],
  // 值裡有 " 時改用單引號包
  [`<a title="say &quot;hi&quot;">x</a>`, `a(title='say "hi"') x`],
  // 被打斷的舊式 entity 照屬性值的規則不解碼
  [`<a href="/s?q=1&notin&page=2">x</a>`, `a(href="/s?q=1&notin&page=2") x`],
  [`<a href='?a=1&amp;b=2'>x</a>`, `a(href="?a=1&b=2") x`],
  [`<a href=?a=1&amp;b=2>x</a>`, `a(href="?a=1&b=2") x`],
  [`<input disabled>`, `input(disabled)`],
  // 解碼後才判斷能不能寫成 .class / #id 簡寫
  [`<p class="a&#32;b">x</p>`, `p.a.b x`],
  [`<p id="&#97;">x</p>`, `p#a x`],
  // 解碼出的 #{ 仍是字串內容，不會變成插值
  [`<p id="&#35;{x}">x</p>`, `p(id="#{x}") x`],
  // 解碼出換行時寫成多行的值
  [`<p title="a&#10;b">x</p>`, "p(title=`a\nb`) x"],
  // script / style 的屬性同樣解碼（只有內容是 raw text）
  [`<script src="?a=1&amp;b=2"></script>`, `script(src="?a=1&b=2")`],
])("解碼：%s", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  [`<a href="?a=1&amp;b=2">x</a>`, "href"],
  [`<a title="&lt;b&gt; &quot;q&quot; &copy; &amp;amp;">x</a>`, "title"],
])("render 後的屬性值與原本相同：%s", (html, name) => {
  const rendered = pug.render(toPug(html));
  expect(attrValue(rendered, name)).toBe(attrValue(html, name));
});

test("位數很多的數字參照不丟例外（#62 的防護）", () => {
  const html = `<a title="&#${"0".repeat(320)}65;">x</a>`;
  expect(toPug(html)).toBe(`a(title="A") x`);
});

test("unescapedAttributes 維持原始字串，render 後與原本相同", () => {
  const html = `<a href="?a=1&amp;b=2" title="&lt;b&gt;">x</a>`;
  const pugSrc = toPug(html, { unescapedAttributes: true });

  expect(pugSrc).toBe(`a(href!="?a=1&amp;b=2", title!="&lt;b&gt;") x`);
  expect(pug.render(pugSrc)).toBe(html);
});
