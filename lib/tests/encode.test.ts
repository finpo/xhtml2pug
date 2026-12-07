import { decodeHTML } from "entities";
import pug from "pug";

import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * encode（預設開啟）照舊把文字裡的 & < > " ' 編碼，但 HTML 會當成字元參照開頭的 &
 * 不再編碼（#55）。原本 &lt; 會變成 &amp;lt;，render 後畫面上直接看到「&lt;」。
 */
type Options = Partial<PublicOptions>;

const toPug = (html: string, options: Options = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

// 文字內容依 HTML 規則解碼後要一樣：轉成 Pug 再 render，畫面上看到的字與原本的 HTML 相同
const visibleText = (html: string) =>
  decodeHTML(html.replace(/<[^>]*>/g, "")).trim();

describe.each(["html", "vue"] as const)("parser %s", (parser) => {
  test.each([
    [`<p>x &lt; y &amp; z</p>`, `p x &lt; y &amp; z`],
    [`<p>&nbsp;&copy;&#169;&#xA9;</p>`, `p &nbsp;&copy;&#169;&#xA9;`],
    // 舊式 entity 沒分號也算（文字內容裡瀏覽器照樣解碼）
    [`<p>&copy 2013</p>`, `p &copy 2013`],
    // 不是字元參照的 & 照舊編碼
    [`<p>Tom & Jerry &# x</p>`, `p Tom &amp; Jerry &amp;# x`],
    [`<p>a &lt;b&gt; "c" 'd'</p>`, `p a &lt;b&gt; &quot;c&quot; &apos;d&apos;`],
  ])("單行文字：%s", (html, expected) => {
    expect(toPug(html, { parser })).toBe(expected);
  });

  test("分成多段的文字（| 開頭的那一行）也一樣", () => {
    expect(toPug(`<p>a &amp; b<br>c &lt; d &copy; e & f</p>`, { parser })).toBe(
      ["p a &amp; b", "  br", "  | c &lt; d &copy; e &amp; f"].join("\n"),
    );
  });

  test("render 後看到的文字與原本的 HTML 相同", () => {
    const html = `<p>x &lt; y &amp; z &copy; 2013 &nbsp;Tom & Jerry &#169;</p>`;
    expect(visibleText(pug.render(toPug(html, { parser })))).toBe(
      visibleText(html),
    );
  });

  test("encode: false 不變", () => {
    expect(toPug(`<p>x &lt; y & z</p>`, { parser, encode: false })).toBe(
      `p x &lt; y & z`,
    );
  });
});
