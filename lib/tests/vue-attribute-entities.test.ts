import pug from "pug";

import { convert } from "../main";

/**
 * vue parser 的一般屬性值照 HTML 規範解碼 entity（#56）。
 *
 * @vue/compiler-core 3.5.26 起用的 entities 7 有 bug：可以不加分號的舊式 entity
 * （&not、&gt、&cent…）後面接英數字、再以非英數字、非 = 結束時，依規範不該解碼，
 * 它卻會解碼，URL 的查詢字串很容易碰到（?q=1&notin&page=2）。
 * 期望值是 vue 3.5.16（entities 4，符合規範）的實際輸出。
 */
const toPug = (html: string) =>
  convert(html, { parser: "vue", bodyLess: true }).trimEnd();

test.each([
  [
    `<a href="/search?q=1&notin&page=2">x</a>`,
    `a(href="/search?q=1&notin&page=2") x`,
  ],
  [`<a href="/s?x=1&gtcc">x</a>`, `a(href="/s?x=1&gtcc") x`],
  [`<img alt="&centerdot price">`, `img(alt="&centerdot price")`],
])("被打斷的舊式 entity 不解碼：%s", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  [`<p title="&amp; &copy; &#169; &#x26;">x</p>`, `p(title="& © © &") x`],
  // 舊式 entity 後面接空白：照規範解碼
  [`<p title="&copy 2013">x</p>`, `p(title="© 2013") x`],
  // 後面接 = 不解碼
  [`<p title="a&cent=b">x</p>`, `p(title="a&cent=b") x`],
  // 數字參照後面接 = 照樣解碼（只有沒分號的具名 entity 才看後面的字），
  // 代理字元換成 U+FFFD。html-entities 這兩處不符規範，所以沒用它
  [`<p title="&#x80=&#xD800;&#65=">x</p>`, `p(title="€=�A=") x`],
  [`<p title='&amp;x'>x</p>`, `p(title="&x") x`],
  [`<p title=&amp;x>x</p>`, `p(title="&x") x`],
  [`<p title="">x</p>`, `p(title="") x`],
  [`<input disabled>`, `input(disabled)`],
])("一般的 entity 照常解碼：%s", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

// 自己從原始字串解碼，就要補上 vue 解碼時順便做的事：class 的空白併成一個再 trim
test.each([
  [`<div class="a\n  b">x</div>`, `.a.b x`],
  [`<div class="  a   b  ">x</div>`, `.a.b x`],
  [`<p class=" a " id="i">x</p>`, `p#i.a x`],
  [`<span class="a&amp;b  c">x</span>`, `span(class="a&b c") x`],
  [`<div class="a\tb\r\nc">x</div>`, `.a.b.c x`],
  // nbsp 不算 vue 的空白，不併；但 trim 會去掉頭尾的 nbsp
  [`<div class="&nbsp;a">x</div>`, `.a x`],
  // 只有 class 這樣處理
  [`<div title="  a   b  ">x</div>`, `div(title="  a   b  ") x`],
])("class 的空白照 vue 的規則合併：%j", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test.each([
  // v-pre 元素上，寫在 v-pre 前面的 directive 會被轉成一般屬性，
  // 它的 value.loc.source 不含外層引號，值本身的引號不能被當成外層引號剝掉
  // v-pre 本身也要保留（#90）
  [`<div :a='"q"' v-pre>x</div>`, `div(:a='"q"', v-pre) x`],
  [`<div :a="'q'" v-pre>x</div>`, `div(:a="'q'", v-pre) x`],
  [`<div title = "a">x</div>`, `div(title="a") x`],
  [`<div title='"'>x</div>`, `div(title='"') x`],
])("屬性值的引號：%s", (html, expected) => {
  expect(toPug(html)).toBe(expected);
});

test("位數很多的數字參照照規範解碼，不丟例外（#62）", () => {
  // entities 6 遇到這種長度會溢位丟 RangeError。前導零不影響值；
  // 超過 0x10FFFF 的換成 U+FFFD
  const zeros = "0".repeat(320);
  const html = `<p title="&#${zeros}65;&#x${zeros}41;&#${"9".repeat(40)};&#x${"F".repeat(300)}">x</p>`;

  expect(toPug(html)).toBe(`p(title="AA��") x`);
});

// directive 的值也照 HTML 規範解碼：Pug render 時會再跳脫，Vue 解碼後才拿到原本的運算式（#88）。
// 原本不解碼，這個測試鎖住的是 #56 時「只改一般屬性」的範圍
test("directive 的值照 HTML 規範解碼", () => {
  expect(toPug(`<p :title="a &amp;&amp; b" @click="x &lt; 1">x</p>`)).toBe(
    `p(:title="a && b", @click="x < 1") x`,
  );
});

/**
 * unescapedAttributes（!=）時 Pug 原樣輸出屬性值，所以保留原始字串、不解碼，與 html parser
 * 相同（#73）。原本先解碼再原樣輸出，&amp;lt; 會變成 <，值與原 HTML 不同。
 */
describe("unescapedAttributes", () => {
  const toUnescapedPug = (html: string) =>
    convert(html, {
      parser: "vue",
      bodyLess: true,
      unescapedAttributes: true,
    }).trimEnd();

  test.each([
    [`<a title="&amp;lt;b&amp;gt;">x</a>`, `a(title!="&amp;lt;b&amp;gt;") x`],
    [`<a href="?a=1&amp;b=2">x</a>`, `a(href!="?a=1&amp;b=2") x`],
    [`<p title="&copy; &#169;">x</p>`, `p(title!="&copy; &#169;") x`],
    // 值裡的 " 照 unescapedAttributes 的規則寫成 &quot;
    [`<p title='say "hi"'>x</p>`, `p(title!="say &quot;hi&quot;") x`],
    // 不解碼就不會碰到 entities 6 的溢位（#62）
    [
      `<p title="&#${"0".repeat(320)}65;">x</p>`,
      `p(title!="&#${"0".repeat(320)}65;") x`,
    ],
  ])("保留原始字串：%s", (html, expected) => {
    expect(toUnescapedPug(html)).toBe(expected);
  });

  test.each([
    [`<a title="&amp;lt;b&amp;gt;" href="?a=1&amp;b=2">x</a>`],
    [`<p title="&copy; &quot;q&quot;" data-x="1 &lt; 2">x</p>`],
  ])("render 後與原 HTML 相同：%s", (html) => {
    expect(pug.render(toUnescapedPug(html))).toBe(html);
  });

  test("script、style 的屬性同樣保留原始字串", () => {
    expect(
      toUnescapedPug(
        `<style media="a &amp;amp; b"></style><script src="?a=1&amp;b=2"></script>`,
      ),
    ).toBe(`style(media!="a &amp;amp; b")
script(src!="?a=1&amp;b=2")`);
  });

  test("class 的空白照樣合併，可以寫成 .a.b", () => {
    expect(toUnescapedPug(`<p class="a\n  b">x</p>`)).toBe(`p.a.b x`);
  });
});
