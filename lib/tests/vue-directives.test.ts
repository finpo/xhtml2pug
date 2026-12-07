import type {
  AttributeNode,
  DirectiveNode,
  TemplateChildNode,
} from "@vue/compiler-dom";
import { NodeTypes, parse } from "@vue/compiler-dom";
import pug from "pug";

import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * vue parser 的 directive 與 v-pre。
 *
 * - #85：directive 值只去掉外層的雙引號，單引號的值被包成字串（@click='go()' → @click="'go()'"，
 *   Vue 把它當成字串常數、click 什麼都不做）；= 前後有空白時屬性消失或值壞掉
 * - #88：directive 值不解碼，Pug render 時又跳脫一次，Vue 拿到的運算式壞掉
 * - #90：Vue 的 parser 不把 v-pre 放進 props，轉出的 Pug 少了 v-pre，原本不會執行的樣板內容變成會執行
 * - #91：v-pre 裡的 directive 被當成一般屬性時，名稱少了冒號（v-bind:x → v-bindx）
 */
type Options = Partial<PublicOptions>;

// doctype html：布林屬性 render 成 v-else，不是 v-else="v-else"（實際使用時是 HTML）
const render = (source: string) => pug.render(source, { doctype: "html" });

const toPug = (html: string, options: Options = {}) =>
  convert(html, { parser: "vue", bodyLess: true, ...options }).trimEnd();

const isDirective = (
  prop: AttributeNode | DirectiveNode,
): prop is DirectiveNode => prop.type === NodeTypes.DIRECTIVE;

// Vue 看到的結構：元素、directive（名稱與 Vue 解碼後的運算式）、一般屬性、插值與文字
const vueShape = (html: string) => {
  const walk = (node: TemplateChildNode): string => {
    if (node.type === NodeTypes.ELEMENT) {
      const props = node.props.map((prop) =>
        isDirective(prop)
          ? `${prop.rawName}={${prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? prop.exp.content : ""}}`
          : `${prop.nameLoc.source}=${JSON.stringify(prop.value?.content)}`,
      );
      return `<${node.tag} ${props.join(" ")}>${node.children.map(walk).join("")}</>`;
    }
    if (node.type === NodeTypes.INTERPOLATION) return `{{${node.loc.source}}}`;
    if (node.type === NodeTypes.TEXT) return node.content.trim();
    return "";
  };
  return parse(html).children.map(walk).join("");
};

test.each([
  [
    "單引號的值",
    `<b :key='item.id' @click='go($event)'>x</b>`,
    `b(:key="item.id", @click="go($event)") x`,
  ],
  ["值裡有雙引號", `<b @click='go("a")'>x</b>`, `b(@click='go("a")') x`],
  [
    "單引號的 slot",
    `<template #item='{ x }'><i>x</i></template>`,
    `template(#item="{ x }")\n  i x`,
  ],
  [
    "= 前後的空白",
    `<b @click = "go()" :key= "k">x</b>`,
    `b(@click="go()", :key="k") x`,
  ],
  ["= 前後換行", `<b @click\n  =\n  "go()">x</b>`, `b(@click="go()") x`],
  [
    "沒有引號",
    `<b :key=item.id v-if=ok>x</b>`,
    `b(:key="item.id", v-if="ok") x`,
  ],
  ["沒有值", `<b v-else>x</b>`, `b(v-else) x`],
  ["空的值", `<b :foo="">x</b>`, `b(:foo="") x`],
])("directive 的值：%s（#85）", (_, html, expected) => {
  expect(toPug(html)).toBe(expected);
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});

test("directive 的值照 HTML 規範解碼，Pug render 時再跳脫（#88）", () => {
  const html = `<p :title="a &amp;&amp; b" @click="x &lt; 1">x</p>`;

  expect(toPug(html)).toBe(`p(:title="a && b", @click="x < 1") x`);
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});

test("unescapedAttributes 時 directive 的值保留原始字串", () => {
  const html = `<p :title="a &amp;&amp; b" @click='go("a")'>x</p>`;
  const source = toPug(html, { unescapedAttributes: true });

  expect(source).toBe(
    `p(:title!="a &amp;&amp; b", @click!="go(&quot;a&quot;)") x`,
  );
  expect(vueShape(render(source))).toBe(vueShape(html));
});

test.each([
  [
    "v-pre 寫在最前面",
    `<div v-pre :a="1"><p :title="evil()">{{ evil() }}</p></div>`,
    `div(v-pre, :a="1")\n  p(:title="evil()") {{ evil() }}`,
  ],
  [
    "v-pre 寫在最後面",
    `<div :a="1" v-pre><p>{{ y }}</p></div>`,
    `div(:a="1", v-pre)\n  p {{ y }}`,
  ],
  [
    "v-pre 夾在中間",
    `<div class="c" v-pre :a="1"><p>{{ y }}</p></div>`,
    `.c(v-pre, :a="1")\n  p {{ y }}`,
  ],
  ["只有 v-pre", `<span v-pre>{{ y }}</span>`, `span(v-pre) {{ y }}`],
])("v-pre 保留下來（#90）：%s", (_, html, expected) => {
  expect(toPug(html)).toBe(expected);
  // render 出來的 HTML 讓 Vue 再解析一次：v-pre 範圍內不能出現插值與 directive
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});

// Vue 讀 directive 名稱時遇到 . 或 : 就結束，這些寫法也是 v-pre
test.each([
  [`<div v-pre.x>{{ evil() }}</div>`],
  [`<div v-pre.a.b>{{ evil() }}</div>`],
  [`<div v-pre:x>{{ evil() }}</div>`],
  [`<div v-pre:[k]>{{ evil() }}</div>`],
  [`<div v-pre:x="y" :a="evil2()">{{ evil() }}</div>`],
  [`<div :a="1"v-pre.x>{{ evil() }}</div>`],
  [`<div\n  class="c"\n  v-pre\n>{{ evil() }}</div>`],
  [`<template v-pre><p>{{ evil() }}</p></template>`],
  [`<MyComp v-pre>{{ evil() }}</MyComp>`],
  [`<div v-pre><p v-pre>{{ evil() }}</p></div>`],
  [`<input v-pre :value="evil()"/>`],
])("v-pre 的各種寫法都保留：%s", (html) => {
  const source = toPug(html);

  expect(source).toContain("v-pre");
  // Vue 再解析一次，結構與原本相同：v-pre 範圍內沒有插值與 directive
  expect(vueShape(render(source))).toBe(vueShape(html));
});

// 不是 v-pre 的不能誤判（誤判會讓 directive 變成不執行的靜態屬性）
test.each([
  [`<div title="v-pre" :a="x">{{ y }}</div>`],
  [`<div data-v-pre :a="x">{{ y }}</div>`],
  [`<div :v-pre="x">{{ y }}</div>`],
  [`<div v-prefoo :a="x">{{ y }}</div>`],
  [`<v-pre :a="x">{{ y }}</v-pre>`],
  // 開始標籤用 </ 結束：最後一段空隙不能讀進後面的 </v-pre
  [`<v-pre :a="x" </v-pre>{{ y }}`],
])("不是 v-pre：%s", (html) => {
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});

test("v-pre 裡的 directive 名稱保留冒號（#91）", () => {
  const html = `<div v-pre><p v-bind:x="1" v-on:click.stop="go">a</p></div>`;

  expect(toPug(html)).toBe(
    `div(v-pre)\n  p(v-bind:x="1", v-on:click.stop="go") a`,
  );
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});
