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

// 不用 vue 解碼好的 attr.value.content：結果會跟著 vue 內部的 entities 版本變。
// entities 7（@vue/compiler-core 3.5.26 起）會把被打斷的舊式 entity 也解碼
// （&notin&page=2 → ¬in&page=2），違反 HTML 規範（#56）。改從原始字串自己解碼。
//
// 用 entities 6 而不是：
// - entities 8.1+：已修好，但只有 ESM，ts-jest 編成 CommonJS 的測試載入不了
// - 已經在用的 html-entities：數字參照的邊界不符規範（&#x80= 不解碼、&#xD800 輸出孤立的代理字元）
//
// 自己解碼就要補上 vue 原本順便做的兩件事：
// - 值從整個屬性的原始字串取：v-pre 元素上，寫在 v-pre 前面的 directive 被轉成一般屬性時，
//   value.loc.source 不含外層引號，值本身的引號會被誤當成外層引號剝掉
// - class 的空白照 vue（compiler-core 的 condense）併成一個再 trim，否則多行的 class 不會輸出成 .a.b
//
// 解碼用 ../entities 的 decodeAttributeValue（含 entities 6 溢位的防護，#62）。
// unescapedAttributes（!=）時 Pug 原樣輸出，原始字串本來就對，不解碼（與 html parser 相同）：
// 原本先解碼再原樣輸出，&amp;lt; 會變成 <，值與原 HTML 不同（#73）
const decodeAttrValue = (attr: AttributeNode, decode: boolean) => {
  const afterName = attr.loc.source.slice(attr.name.length);
  const value = afterName
    .slice(afterName.indexOf("=") + 1)
    .replace(/^[ \t\n\f\r]+/, ""); // 只去 ASCII 空白：title=&nbsp;x 的 nbsp 是值的一部分
  const quote = value[0];
  const quoted =
    value.length >= 2 &&
    (quote === '"' || quote === "'") &&
    value.endsWith(quote);
  const raw = quoted ? value.slice(1, -1) : value;
  const decoded = decode ? decodeAttributeValue(raw) : raw;
  return attr.name === "class"
    ? decoded.replace(/[ \t\n\f\r]+/g, " ").trim()
    : decoded;
};

export const parseAttrs = (
  attrs: Array<AttributeNode | DirectiveNode>,
  decode: boolean
): Attr[] =>
  attrs.map((attr) => {
    if (isAttr(attr)) {
      return {
        key: attr.name,
        value: attr.value && decodeAttrValue(attr, decode),
      };
    }

    const firstEqual = attr.loc.source.indexOf("=");
    if (firstEqual === -1) {
      return {
        key: attr.loc.source,
      };
    }

    const [key, value] = [
      attr.loc.source.slice(0, firstEqual),
      attr.loc.source.slice(firstEqual + 1),
    ];
    return {
      key,
      value: value.replace(/^"|"$/g, ""),
    };
  });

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
  attrs: parseAttrs(child.props, decode),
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
