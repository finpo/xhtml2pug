import pug from "pug";

import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * 沒有值的 class / style（#95）。
 *
 * 原本照布林屬性寫成 div(class)，Pug 對 class / style 有特別處理，render 成 class="true"：元素多了
 * 一個叫 true 的 class，style="true" 是無效的樣式。寫成空字串時 Pug 省略空的 class / style，
 * class 清單與樣式都是空的，與瀏覽器解析 <div class> 的結果相同。
 */
type Options = Partial<PublicOptions>;

const render = (html: string, options: Options = {}) =>
  pug.render(convert(html, { bodyLess: true, ...options }), {
    doctype: "html",
  });

describe.each<[string, Options]>([
  ["html parser", {}],
  ["vue parser", { parser: "vue" }],
  ["unescapedAttributes", { unescapedAttributes: true }],
  ["不用逗號", { attrComma: false }],
])("%s", (_, options) => {
  test.each([
    [`<div class>x</div>`, `<div>x</div>`],
    [`<div style>x</div>`, `<div>x</div>`],
    [`<div class id="a">x</div>`, `<div id="a">x</div>`],
    [`<div class="a" style>x</div>`, `<div class="a">x</div>`],
  ])("%s", (html, expected) => {
    expect(render(html, options)).toBe(expected);
  });

  test("其他沒有值的屬性照舊是布林屬性", () => {
    expect(render(`<input disabled required>`, options)).toBe(
      `<input disabled required>`,
    );
  });
});
