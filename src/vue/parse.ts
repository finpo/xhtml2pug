// Vue 轉接（REIMAGINED_ARCHITECTURE.md §5；RULE-005、006、017、036、037）。
//
// - @vue/compiler-dom 的 parse()，選項全部明確傳入（VUE_PARSER_OPTIONS），不受 NODE_ENV 與打包方式影響。
// - 屬性值取自 loc.source 的原始寫法並去掉外層引號（RULE-005），class 的空白合併（RULE-006），
//   名稱與順序照原始寫法（RULE-037），補回被 Vue 吃掉的 v-pre（RULE-017）。
// - 遇到第一個錯誤就丟出（不傳 onError）；接住後轉成 ConvertError，訊息用 errorMessages[code] 自己組。
// - vue 路徑專屬的「元素裡的文字逐行 trim」（legacy compile-ast.ts:186-193）要等包上 html > body
//   之後才知道哪些是元素的子節點，所以這裡只在 Document 標記 trimTextLines，由正規化層執行。
import {
  errorMessages,
  parse,
  parserOptions,
  type AttributeNode,
  type DirectiveNode,
  type ElementNode,
  type ParserOptions,
  type TemplateChildNode,
} from "@vue/compiler-dom";

import type { Attribute, Document, Node } from "../ast.ts";
import { decodeAttributeValue } from "../entities.ts";
import { ConvertError, type SourceLocation } from "../errors.ts";
import type { ParseOptions } from "../options.ts";

// @vue/compiler-core 的 NodeTypes（const enum，isolatedModules 下不能直接用）
const ELEMENT = 1;
const TEXT = 2;
const COMMENT = 3;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;

/**
 * 明確傳給 @vue/compiler-dom parse() 的選項（§5 的表）：
 * - comments: true — RULE-036 的 6.0 處置：一律保留註解，不隨 NODE_ENV 改變
 * - whitespace: "condense" — 與 5.3.7（Vue 的預設值）相同
 * - decodeEntities: 原樣回傳 — 只用 loc.source。瀏覽器打包版（esm-bundler）預設用 innerHTML 解碼，
 *   是 DOM sink，也需要 document，所以覆寫。Node 版（cjs）的 parserOptions 沒有 decodeEntities，
 *   而且收到這個選項時每次 parse 都會 console.warn，所以只在打包版傳入
 * - onWarn: 不做事 — 函式庫不寫 stderr
 */
export const VUE_PARSER_OPTIONS: Readonly<ParserOptions> = Object.freeze({
  comments: true,
  whitespace: "condense",
  onWarn: (): void => {},
  ...(parserOptions.decodeEntities
    ? { decodeEntities: (rawText: string): string => rawText }
    : {}),
});

/** 屬性原始字串（名稱="值"）裡名稱後面的值：去掉 = 前後的 ASCII 空白與外層的引號；沒有 = 時是 undefined */
const isAsciiSpace = (code: number): boolean =>
  code === 0x20 ||
  code === 0x09 ||
  code === 0x0a ||
  code === 0x0c ||
  code === 0x0d;

const rawValue = (source: string, name: string): string | undefined => {
  let i = name.length;
  while (i < source.length && isAsciiSpace(source.charCodeAt(i))) i++;
  if (source.charCodeAt(i) !== 0x3d) return undefined; // =
  i++;
  // 只去 ASCII 空白：title=&nbsp;x 的 nbsp 是值的一部分
  while (i < source.length && isAsciiSpace(source.charCodeAt(i))) i++;
  const quote = source.charCodeAt(i);
  const quoted =
    source.length - i >= 2 &&
    (quote === 0x22 || quote === 0x27) &&
    source.charCodeAt(source.length - 1) === quote;
  return quoted ? source.slice(i + 1, -1) : source.slice(i);
};

/**
 * 不用 Vue 解碼好的值（會跟著 Vue 內部的 entities 版本變，#56），從原始字串自己解碼（RULE-016）；
 * unescapedAttributes 時保留原始字串。class 的空白照 Vue 的 condense 併成一個再 trim（RULE-006）。
 */
const attrValue = (
  name: string,
  source: string,
  decode: boolean,
): string | undefined => {
  const raw = rawValue(source, name);
  if (raw === undefined) return undefined;
  const text = decode ? decodeAttributeValue(raw) : raw;
  return name === "class" ? text.replace(/[ \t\n\f\r]+/g, " ").trim() : text;
};

/**
 * 名稱用原始字串（RULE-037）：v-pre 裡的 directive 被當成一般屬性時，attr.name 少了冒號（#91）。
 * directive 的 rawName 是原本的寫法（:key、@click.stop、#item）
 */
const attrName = (attr: AttributeNode | DirectiveNode): string =>
  attr.type === ATTRIBUTE
    ? attr.nameLoc.source
    : (attr.rawName ?? attr.loc.source.split(/[=\s]/)[0] ?? "");

const attrsOf = (props: ElementNode["props"], decode: boolean): Attribute[] =>
  props.map((prop) => {
    const name = attrName(prop);
    const value = attrValue(name, prop.loc.source, decode);
    return value === undefined ? { name } : { name, value };
  });

/**
 * Vue 的 parser 遇到 v-pre 就進入 v-pre 模式，但不把它放進 props（RULE-017，#90）。從開始標籤的
 * 原始字串找回來：props 之間的空隙只會有 HTML 空白、/ 與 v-pre 本身；Vue 讀 directive 名稱時遇到
 * . 或 : 就結束，v-pre.x、v-pre:arg 也是 v-pre。最後一段空隙到第一個 > 或 < 為止。
 */
const V_PRE = /(?:^|[\s/])v-pre(?=[\s/>=.:]|$)/;

/** 開始標籤的結尾（最後一個屬性之後的第一個 > 或 <）；找不到時是原始字串的長度 */
const openTagEnd = (source: string, from: number): number => {
  const gt = source.indexOf(">", from);
  const lt = source.indexOf("<", from);
  if (gt === -1) return lt === -1 ? source.length : lt;
  return lt === -1 ? gt : Math.min(gt, lt);
};

const withVPre = (element: ElementNode, attrs: Attribute[]): Attribute[] => {
  const source = element.loc.source;
  const base = element.loc.start.offset;
  // 開始標籤裡沒有 v-pre 這幾個字就不用逐段比對（大部分元素）
  const last = element.props[element.props.length - 1];
  const tagStart = 1 + element.tag.length;
  const tagEnd = openTagEnd(
    source,
    last ? last.loc.end.offset - base : tagStart,
  );
  const vPre = source.indexOf("v-pre", tagStart);
  if (vPre === -1 || vPre >= tagEnd) return attrs;

  let from = tagStart;
  for (let i = 0; i <= element.props.length; i++) {
    const prop = element.props[i];
    let to: number;
    if (prop) {
      to = prop.loc.start.offset - base;
    } else {
      const end = source.slice(from).search(/[<>]/);
      to = end === -1 ? source.length : from + end;
    }
    if (V_PRE.test(source.slice(from, to))) {
      return [...attrs.slice(0, i), { name: "v-pre" }, ...attrs.slice(i)];
    }
    if (prop) from = prop.loc.end.offset - base;
  }
  return attrs;
};

/** 用明確的堆疊轉換，深層巢狀不會堆疊溢位（SEC-009） */
const convertChildren = (
  children: readonly TemplateChildNode[],
  decode: boolean,
): Node[] => {
  const root: Node[] = [];
  const pending: Array<readonly [readonly TemplateChildNode[], Node[]]> = [
    [children, root],
  ];
  for (let item = pending.pop(); item; item = pending.pop()) {
    const [source, nodes] = item;
    for (const child of source) {
      switch (child.type) {
        case TEXT:
        case INTERPOLATION:
          nodes.push({ kind: "text", value: child.loc.source });
          break;
        case COMMENT:
          nodes.push({ kind: "comment", value: child.content.trim() });
          break;
        case ELEMENT:
          if (child.tag === "script" || child.tag === "style") {
            nodes.push({
              kind: "raw",
              name: child.tag,
              attrs: attrsOf(child.props, decode),
              value: child.children
                .map((c) =>
                  "content" in c && typeof c.content === "string"
                    ? c.content
                    : "",
                )
                // 不先 trim：第一行的縮排要留著，正規化層才算得出共同縮排（F3）
                .join("\n"),
            });
          } else {
            const elementChildren: Node[] = [];
            nodes.push({
              kind: "element",
              name: child.tag,
              attrs: withVPre(child, attrsOf(child.props, decode)),
              children: elementChildren,
            });
            pending.push([child.children, elementChildren]);
          }
          break;
        default:
          // parse() 的結果只有上面幾種節點（IF、FOR 等由 transform 產生）
          break;
      }
    }
  }
  return root;
};

interface VueCompilerError extends SyntaxError {
  code: number;
  loc?: SourceLocation | null;
}

const isVueCompilerError = (error: unknown): error is VueCompilerError =>
  error instanceof SyntaxError &&
  typeof (error as { code?: unknown }).code === "number";

const toConvertError = (error: VueCompilerError): ConvertError => {
  const message =
    errorMessages[error.code as keyof typeof errorMessages] ?? error.message;
  const start = error.loc?.start ?? { line: 1, column: 1, offset: 0 };
  const end = error.loc?.end ?? start;
  return new ConvertError(
    message,
    error.code,
    {
      start: { line: start.line, column: start.column, offset: start.offset },
      end: { line: end.line, column: end.column, offset: end.offset },
    },
    { cause: error },
  );
};

export function parseVue(source: string, options: ParseOptions): Document {
  let root;
  try {
    root = parse(source, VUE_PARSER_OPTIONS);
  } catch (error) {
    throw isVueCompilerError(error) ? toConvertError(error) : error;
  }
  return {
    children: convertChildren(root.children, options.decodeAttributes),
    attrNamesCaseInsensitive: false,
    trimTextLines: true,
    whitespaceCondensed: true,
  };
}
