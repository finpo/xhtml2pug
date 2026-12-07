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

test("v-pre 裡的 directive 名稱保留冒號（#91）", () => {
  const html = `<div v-pre><p v-bind:x="1" v-on:click.stop="go">a</p></div>`;

  expect(toPug(html)).toBe(
    `div(v-pre)\n  p(v-bind:x="1", v-on:click.stop="go") a`,
  );
  expect(vueShape(render(toPug(html)))).toBe(vueShape(html));
});
