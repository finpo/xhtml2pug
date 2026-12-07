// 只匯入用得到的兩個檔案，不從 hyntax 的進入點匯入：進入點會一併載入用 Node stream
// 的 stream-tokenizer，瀏覽器（Vite 等）裡一載入就丟錯（#70）。要寫 .js：dist 是 ESM，
// Node 的 ESM 匯入子路徑必須寫副檔名（5.3.2 就是因此改成從進入點匯入）。
// 進入點只拿型別（import type 在 build 後會消失）
import type { TreeConstructor } from "hyntax";
import constructTree from "hyntax/lib/construct-tree.js";
import tokenize from "hyntax/lib/tokenize.js";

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

const parseAttrs = (attrs: TagAttribute[] = []) =>
  attrs.map((attr) => {
    if (!attr.key) {
      return { key: attr.value?.content ?? "" };
    }
    return { key: attr.key.content, value: attr.value?.content };
  });

const parseText = (child: TextNode): Text => ({
  node: Node.Text,
  value: child.content.value.content,
});

const parseComment = (child: CommentNode): Comment => ({
  node: Node.Comment,
  value: child.content.value.content,
});

const parseDoctype = (child: DoctypeNode): Doctype => ({
  node: Node.Doctype,
  attrs: parseAttrs(child.content.attributes as never),
});

const parseScript = (child: ScriptNode): Script => ({
  node: Node.Script,
  attrs: parseAttrs(child.content.attributes),
  value: child.content.value?.content ?? "",
});

const parseStyle = (child: StyleNode): Style => ({
  node: Node.Style,
  attrs: parseAttrs(child.content.attributes),
  value: child.content.value?.content ?? "",
});

const parseTag = (child: TagNode, children: Array<Tag | Text>): Tag => ({
  node: Node.Tag,
  attrs: parseAttrs(child.content.attributes),
  name: child.content.name,
  children,
});

// 不用 import AST = TreeConstructor.AST 的別名：Parcel 產生 dist/types.d.ts 時會把
// export 函式用到的別名留在型別檔裡，使用端會找不到 TreeConstructor
export function convertHtmlAst(ast: TreeConstructor.AST): Nodes[] {
  const deepConvert = (children: AnyNode[]): Nodes[] =>
    children.reduce<Nodes[]>((acc, child) => {
      if (isText(child)) {
        const textNode = parseText(child);
        return textNode ? acc.concat(textNode) : acc;
      }

      if (isComment(child)) {
        return acc.concat(parseComment(child));
      }

      if (isDoctype(child)) {
        return acc.concat(parseDoctype(child));
      }

      if (isScript(child)) {
        return acc.concat(parseScript(child));
      }

      if (isStyle(child)) {
        return acc.concat(parseStyle(child));
      }

      /* istanbul ignore else */
      if (isTag(child)) {
        const children = deepConvert(child.content.children ?? []);
        return acc.concat(parseTag(child, children as Array<Tag | Text>));
      }

      /* istanbul ignore next */
      return acc;
    }, []);

  return deepConvert(ast.content.children);
}

export function buildHtmlAst(html: string) {
  return convertHtmlAst(constructTree(tokenize(html).tokens).ast);
}
