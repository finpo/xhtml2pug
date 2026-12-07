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
import { decodeHTMLAttribute } from "entities";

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
// entities 6 遇到位數很多的數字參照會溢位丟 RangeError（#62），解碼前先縮短位數，值不變：
// 去掉前導零；剩下超過 8 位一定大於 0x10FFFF，照規範本來就解成 U+FFFD，直接換成 FFFD。
// 只動數字本身，後面接的字（; 或其他）不變，解碼的判斷因此相同。
//
// 不能只 catch 掉例外：entities 6 的 decode 共用一個模組層級的 decoder，throw 之後殘留的
// 內容會接在同一個 process 下一次解碼結果的前面（一次失敗的轉換會漏進下一次無關的轉換）。
// 之後任何新的 decodeHTML / decodeHTMLAttribute 呼叫點都要先套這個防護（例如 #64）
const shortenNumericRefs = (value: string) =>
  value.replace(
    /&#(?:([xX])([0-9a-fA-F]+)|([0-9]+))/g,
    (_, x: string | undefined, hex: string | undefined, dec: string | undefined) => {
      const digits = (hex ?? dec ?? "").replace(/^0+(?=.)/, "");
      if (digits.length <= 8) return `&#${x ?? ""}${digits}`;
      return x ? `&#${x}FFFD` : "&#65533";
    }
  );

const decodeAttrValue = (attr: AttributeNode) => {
  const afterName = attr.loc.source.slice(attr.name.length);
  const value = afterName
    .slice(afterName.indexOf("=") + 1)
    .replace(/^[ \t\n\f\r]+/, ""); // 只去 ASCII 空白：title=&nbsp;x 的 nbsp 是值的一部分
  const quote = value[0];
  const quoted =
    value.length >= 2 &&
    (quote === '"' || quote === "'") &&
    value.endsWith(quote);
  const decoded = decodeHTMLAttribute(
    shortenNumericRefs(quoted ? value.slice(1, -1) : value)
  );
  return attr.name === "class"
    ? decoded.replace(/[ \t\n\f\r]+/g, " ").trim()
    : decoded;
};

export const parseAttrs = (
  attrs: Array<AttributeNode | DirectiveNode>
): Attr[] =>
  attrs.map((attr) => {
    if (isAttr(attr)) {
      return {
        key: attr.name,
        value: attr.value && decodeAttrValue(attr),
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
  children: Array<Tag | Text>
): Tag => ({
  node: Node.Tag,
  name: child.tag,
  attrs: parseAttrs(child.props),
  children,
});

const parseScript = (child: PlainElementNode): Script => ({
  node: Node.Script,
  attrs: parseAttrs(child.props),
  value: child.children
    .map((el) => (el as TextNode).content)
    .join("\n")
    .trim(),
});

const parseStyle = (child: PlainElementNode): Style => ({
  node: Node.Style,
  attrs: parseAttrs(child.props),
  value: child.children
    .map((el) => (el as TextNode).content)
    .join("\n")
    .trim(),
});

const parseInterpolation = (child: InterpolationNode): Text => ({
  node: Node.Text,
  value: child.loc.source,
});

export function convertVueAst(ast: RootNode): Nodes[] {
  const deepConvert = (children: TemplateChildNode[]): Nodes[] =>
    children.reduce<Nodes[]>((acc, child) => {
      if (isText(child)) {
        return acc.concat(parseText(child));
      }

      if (isInterpolation(child)) {
        return acc.concat(parseInterpolation(child));
      }

      if (isComment(child)) {
        return acc.concat(parseComment(child));
      }

      if (isElement(child) && child.tag === "script") {
        return acc.concat(parseScript(child));
      }

      if (isElement(child) && child.tag === "style") {
        return acc.concat(parseStyle(child));
      }

      /* istanbul ignore else */
      if (isElement(child)) {
        const children = deepConvert(child.children);
        return acc.concat(parseTag(child, children as Array<Tag | Text>));
      }

      console.error(child);
      return acc;
    }, []);

  return deepConvert(ast.children);
}

export function buildVueAst(html: string) {
  return convertVueAst(parse(html));
}
