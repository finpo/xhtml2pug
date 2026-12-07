import type {
  AttributeNode,
  CommentNode,
  DirectiveNode,
  InterpolationNode,
  PlainElementNode,
  RootNode,
  TemplateChildNode,
  TextNode,
} from "@vue/compiler-dom";
import { parse } from "@vue/compiler-dom";

import { decodeAttributeValue } from "../entities";
import type { Attr, Comment, Nodes, Script, Style, Tag, Text } from "../models";
import { Node } from "../models";

const NodeTypes = {
  ELEMENT: 1,
  TEXT: 2,
  COMMENT: 3,
  ATTRIBUTE: 6,
  DIRECTIVE: 7,
  INTERPOLATION: 5,
};

const isElement = (child: TemplateChildNode): child is PlainElementNode =>
  child.type === NodeTypes.ELEMENT;
const isText = (child: TemplateChildNode): child is TextNode =>
  child.type === NodeTypes.TEXT;
const isComment = (child: TemplateChildNode): child is CommentNode =>
  child.type === NodeTypes.COMMENT;
const isAttr = (attr: AttributeNode | DirectiveNode): attr is AttributeNode =>
  attr.type === NodeTypes.ATTRIBUTE;
const isInterpolation = (
  child: TemplateChildNode
): child is InterpolationNode => child.type === NodeTypes.INTERPOLATION;

// 屬性原始字串（名稱="值"）裡名稱後面的值：去掉 = 前後的 ASCII 空白與外層的雙引號或單引號；
// 沒有 = 時是 undefined。從整個屬性的原始字串取：
// - v-pre 元素上，寫在 v-pre 前面的 directive 被轉成一般屬性時，value.loc.source 不含外層引號，
//   值本身的引號會被誤當成外層引號剝掉
// - 一般屬性與 directive 共用：directive 原本只去掉外層的雙引號，單引號的值被包成字串
//   （@click='go()' → @click="'go()'"，Vue 把它當成字串常數），= 前後有空白時屬性消失或值壞掉（#85）
const rawValue = (source: string, name: string) => {
  const rest = source.slice(name.length).replace(/^[ \t\n\f\r]+/, "");
  if (!rest.startsWith("=")) return undefined;
  const value = rest.slice(1).replace(/^[ \t\n\f\r]+/, ""); // 只去 ASCII 空白：title=&nbsp;x 的 nbsp 是值的一部分
  const quote = value[0];
  const quoted =
    value.length >= 2 &&
    (quote === '"' || quote === "'") &&
    value.endsWith(quote);
  return quoted ? value.slice(1, -1) : value;
};

// 不用 vue 解碼好的 attr.value.content：結果會跟著 vue 內部的 entities 版本變。
// entities 7（@vue/compiler-core 3.5.26 起）會把被打斷的舊式 entity 也解碼
// （&notin&page=2 → ¬in&page=2），違反 HTML 規範（#56）。改從原始字串自己解碼，用 entities 6 而不是：
// - entities 8.1+：已修好，但只有 ESM，ts-jest 編成 CommonJS 的測試載入不了
// - 已經在用的 html-entities：數字參照的邊界不符規範（&#x80= 不解碼、&#xD800 輸出孤立的代理字元）
//
// 解碼用 ../entities 的 decodeAttributeValue（含 entities 6 溢位的防護，#62）：
// - directive 的值也解碼：Pug render 時會再跳脫，Vue 解碼後才拿到原本的運算式；原本不解碼，
//   :title="a &amp;&amp; b" 到了 Vue 變成 a &amp;&amp; b（#88）
// - unescapedAttributes（!=）時 Pug 原樣輸出，原始字串本來就對，不解碼（與 html parser 相同）：
//   原本先解碼再原樣輸出，&amp;lt; 會變成 <，值與原 HTML 不同（#73）
// - class 的空白照 vue（compiler-core 的 condense）併成一個再 trim，否則多行的 class 不會輸出成 .a.b
const attrValue = (name: string, source: string, decode: boolean) => {
  const raw = rawValue(source, name);
  if (raw === undefined) return undefined;
  const text = decode ? decodeAttributeValue(raw) : raw;
  return name === "class" ? text.replace(/[ \t\n\f\r]+/g, " ").trim() : text;
};

// 名稱用原始字串：v-pre 裡的 directive 被當成一般屬性時，attr.name 少了冒號
// （v-bind:x → v-bindx），nameLoc.source 才對（#91）。directive 的 rawName 是原本的寫法
// （:key、@click.stop、#item）；Vue 3.4 以後的 parser 一定會設，後備只是保險
const attrName = (attr: AttributeNode | DirectiveNode) =>
  isAttr(attr)
    ? attr.nameLoc.source
    : (attr.rawName ?? attr.loc.source.split(/[=\s]/)[0]);

export const parseAttrs = (
  attrs: Array<AttributeNode | DirectiveNode>,
  decode: boolean
): Attr[] =>
  attrs.map((attr) => {
    const key = attrName(attr);
    return { key, value: attrValue(key, attr.loc.source, decode) };
  });

// Vue 的 parser 遇到 v-pre 就進入 v-pre 模式，但不把它放進 props，元素節點上也沒有記錄：轉出的 Pug
// 少了 v-pre，原本不會被 Vue 編譯的內容變成會執行（輸入不受信任時是樣板注入，#90）。
//
// 從開始標籤的原始字串找回來：props 只少了 v-pre，所以 props 之間的空隙只會有 HTML 空白、/ 與
// v-pre 本身。Vue 讀 directive 名稱時遇到 . 或 : 就結束，v-pre.x、v-pre:arg 也是 v-pre。最後一段
// 空隙到第一個 > 或 < 為止（開始標籤可能用 </ 結束，不能讀進後面的內容）。放回它在屬性之間的
// 位置；修飾子、參數、值對 v-pre 沒有作用，只輸出 v-pre
const V_PRE = /(?:^|[\s/])v-pre(?=[\s/>=.:]|$)/;

const withVPre = (child: PlainElementNode, attrs: Attr[]): Attr[] => {
  const source = child.loc.source;
  const base = child.loc.start.offset;
  let from = 1 + child.tag.length;
  for (let i = 0; i <= child.props.length; i++) {
    const prop = child.props[i];
    let to: number;
    if (prop) {
      to = prop.loc.start.offset - base;
    } else {
      const end = source.slice(from).search(/[<>]/);
      to = end === -1 ? source.length : from + end;
    }
    if (V_PRE.test(source.slice(from, to))) {
      return [...attrs.slice(0, i), { key: "v-pre" }, ...attrs.slice(i)];
    }
    if (prop) from = prop.loc.end.offset - base;
  }
  return attrs;
};

export const parseText = (child: TextNode): Text => ({
  node: Node.Text,
  value: child.loc.source,
});
export const parseComment = (child: CommentNode): Comment => ({
  node: Node.Comment,
  value: child.content.trim(),
});
export const parseTag = (
  child: PlainElementNode,
  children: Array<Tag | Text>,
  decode: boolean
): Tag => ({
  node: Node.Tag,
  name: child.tag,
  attrs: withVPre(child, parseAttrs(child.props, decode)),
  children,
});

const parseScript = (child: PlainElementNode, decode: boolean): Script => ({
  node: Node.Script,
  attrs: parseAttrs(child.props, decode),
  value: child.children
    .map((el) => (el as TextNode).content)
    .join("\n")
    .trim(),
});

const parseStyle = (child: PlainElementNode, decode: boolean): Style => ({
  node: Node.Style,
  attrs: parseAttrs(child.props, decode),
  value: child.children
    .map((el) => (el as TextNode).content)
    .join("\n")
    .trim(),
});

const parseInterpolation = (child: InterpolationNode): Text => ({
  node: Node.Text,
  value: child.loc.source,
});

export function convertVueAst(
  ast: RootNode,
  decodeAttributes: boolean,
): Nodes[] {
  const convertChild = (child: TemplateChildNode): Nodes | undefined => {
    if (isText(child)) return parseText(child);
    if (isInterpolation(child)) return parseInterpolation(child);
    if (isComment(child)) return parseComment(child);
    if (isElement(child) && child.tag === "script") {
      return parseScript(child, decodeAttributes);
    }
    if (isElement(child) && child.tag === "style") {
      return parseStyle(child, decodeAttributes);
    }

    /* istanbul ignore else */
    if (isElement(child)) {
      const children = deepConvert(child.children);
      return parseTag(child, children as Array<Tag | Text>, decodeAttributes);
    }

    console.error(child);
    return undefined;
  };

  // 用 push 累積，不在 reduce 裡 acc.concat：concat 每次複製整個陣列，同一層的節點很多時
  // 是平方時間（#76）
  const deepConvert = (children: TemplateChildNode[]): Nodes[] => {
    const nodes: Nodes[] = [];
    for (const child of children) {
      const node = convertChild(child);
      if (node) nodes.push(node);
    }
    return nodes;
  };

  return deepConvert(ast.children);
}

export function buildVueAst(html: string, decodeAttributes: boolean) {
  return convertVueAst(parse(html), decodeAttributes);
}
