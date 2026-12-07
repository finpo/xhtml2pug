// 只匯入用得到的兩個檔案，不從 hyntax 的進入點匯入：進入點會一併載入用 Node stream
// 的 stream-tokenizer，瀏覽器（Vite 等）裡一載入就丟錯（#70）。要寫 .js：dist 是 ESM，
// Node 的 ESM 匯入子路徑必須寫副檔名（5.3.2 就是因此改成從進入點匯入）。
// 依賴 hyntax 的 package.json 沒有 exports 欄位（1.1.9 是 2022 年的最後一版）：將來若加了
// exports 卻沒開放 lib/ 底下的檔案，這兩行會解析不到。使用端照 ^1.1.9 會直接裝到新版而壞掉；
// repo 的 package.test.ts 用 lockfile 鎖住的版本，要等 lockfile 更新到那一版才會抓到。
// 進入點只拿型別（import type 在 build 後會消失）。
//
// 子路徑的型別宣告在 lib/typings/hyntax.d.ts。tsc 靠 tsconfig 的 include 讀得到，但 Parcel
// 產生 dist/types.d.ts 時只從進入點建 program，沒有這行 reference 會多出「找不到宣告檔」的警告
// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- 理由見上
/// <reference path="../typings/hyntax.d.ts" />
import type { TreeConstructor } from "hyntax";
import constructTree from "hyntax/lib/construct-tree.js";
import tokenize from "hyntax/lib/tokenize.js";

import { decodeAttributeValue } from "../entities";
import {
  Comment,
  Doctype,
  Node,
  Nodes,
  Script,
  Style,
  Tag,
  Text,
} from "../models";

type AnyNode = TreeConstructor.AnyNode;
type CommentNode = TreeConstructor.CommentNode;
type DoctypeNode = TreeConstructor.DoctypeNode;
type ScriptNode = TreeConstructor.ScriptNode;
type StyleNode = TreeConstructor.StyleNode;
type TagAttribute = TreeConstructor.TagAttribute;
type TagNode = TreeConstructor.TagNode;
type TextNode = TreeConstructor.TextNode;

const isTag = (child: AnyNode): child is TagNode => child.nodeType === "tag";
const isDoctype = (child: AnyNode): child is DoctypeNode =>
  child.nodeType === "doctype";
const isText = (child: AnyNode): child is TextNode => child.nodeType === "text";
const isComment = (child: AnyNode): child is CommentNode =>
  child.nodeType === "comment";
const isScript = (child: AnyNode): child is ScriptNode =>
  child.nodeType === "script";
const isStyle = (child: AnyNode): child is StyleNode =>
  child.nodeType === "style";

// hyntax 給的是屬性值的原始字串（含 entity）。Pug 預設會跳脫屬性值，原樣交給它的話
// &amp; 會被再跳脫一次（href="?a=1&amp;b=2" render 成 &amp;amp;，連結壞掉，#64），所以先照
// HTML 規範解碼。unescapedAttributes（!=）時 Pug 原樣輸出，原始字串本來就對，不解碼
const parseAttrs = (attrs: TagAttribute[] = [], decode: boolean) =>
  attrs.map((attr) => {
    if (!attr.key) {
      return { key: attr.value?.content ?? "" };
    }
    const value = attr.value?.content;
    return {
      key: attr.key.content,
      value:
        decode && value !== undefined ? decodeAttributeValue(value) : value,
    };
  });

const parseText = (child: TextNode): Text => ({
  node: Node.Text,
  value: child.content.value.content,
});

// hyntax 遇到沒結束的註解（少了 -->）時丟掉後面的內容，節點也沒有 value，原本讀
// value.content 就丟 TypeError（#67）。照瀏覽器的做法，註解一路延伸到輸入結尾，
// 內容從原始字串補回
const parseComment = (child: CommentNode, html: string): Comment => ({
  node: Node.Comment,
  value:
    child.content.value?.content ??
    (child.content.end ? "" : html.slice(child.content.start.endPosition + 1)),
});

const parseDoctype = (child: DoctypeNode, decode: boolean): Doctype => ({
  node: Node.Doctype,
  attrs: parseAttrs(child.content.attributes as never, decode),
});

const parseScript = (child: ScriptNode, decode: boolean): Script => ({
  node: Node.Script,
  attrs: parseAttrs(child.content.attributes, decode),
  value: child.content.value?.content ?? "",
});

const parseStyle = (child: StyleNode, decode: boolean): Style => ({
  node: Node.Style,
  attrs: parseAttrs(child.content.attributes, decode),
  value: child.content.value?.content ?? "",
});

const parseTag = (
  child: TagNode,
  children: Array<Tag | Text>,
  decode: boolean,
): Tag => ({
  node: Node.Tag,
  attrs: parseAttrs(child.content.attributes, decode),
  name: child.content.name,
  children,
});

// 不用 import AST = TreeConstructor.AST 的別名：Parcel 產生 dist/types.d.ts 時會把
// export 函式用到的別名留在型別檔裡，使用端會找不到 TreeConstructor
export function convertHtmlAst(
  ast: TreeConstructor.AST,
  html: string,
  decodeAttributes: boolean,
): Nodes[] {
  const deepConvert = (children: AnyNode[]): Nodes[] =>
    children.reduce<Nodes[]>((acc, child) => {
      if (isText(child)) {
        const textNode = parseText(child);
        return textNode ? acc.concat(textNode) : acc;
      }

      if (isComment(child)) {
        return acc.concat(parseComment(child, html));
      }

      if (isDoctype(child)) {
        return acc.concat(parseDoctype(child, decodeAttributes));
      }

      if (isScript(child)) {
        return acc.concat(parseScript(child, decodeAttributes));
      }

      if (isStyle(child)) {
        return acc.concat(parseStyle(child, decodeAttributes));
      }

      /* istanbul ignore else */
      if (isTag(child)) {
        const children = deepConvert(child.content.children ?? []);
        return acc.concat(
          parseTag(child, children as Array<Tag | Text>, decodeAttributes),
        );
      }

      /* istanbul ignore next */
      return acc;
    }, []);

  // 輸入只有 </、<p 這類沒結束的標籤時，hyntax 丟掉它們，document 連 children 都沒有（#67）
  return deepConvert(ast.content.children ?? []);
}

export function buildHtmlAst(html: string, decodeAttributes: boolean) {
  return convertHtmlAst(
    constructTree(tokenize(html).tokens).ast,
    html,
    decodeAttributes,
  );
}
