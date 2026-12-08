// 文件骨架的正規化（REIMAGINED_ARCHITECTURE.md §2；RULE-021、022、023、034）。
//
// - 前導區：doctype 及其前後的註解留在 html 外面，中間的空白文字丟掉（RULE-021）。
// - 沒有 <html> 時包成 html > [head] body（RULE-034）；head 放最前，其他內容依原順序併入 body，
//   不丟內容（RULE-022）。
// - 多個 body 合併：同名屬性以第一個 body 為準，缺的由後面的 body 補上（RULE-023）。
// - bodyLess 時原樣回傳。
// 只複製有變的節點，其他沿用原物件（§9）。
import type { Document, Element, Node } from "../ast.ts";
import type { NormalizeOptions } from "../options.ts";

/** 只看 ASCII 空白（HTML 的空白）：NBSP 這類字元是內容 */
const WHITESPACE_ONLY = /^[ \t\n\f\r]*$/;
const isWhitespaceText = (node: Node): boolean =>
  node.kind === "text" && WHITESPACE_ONLY.test(node.value);

const isTopLevelTag =
  (name: string) =>
  (node: Node): node is Element =>
    node.kind === "element" && node.name === name;
const isHead = isTopLevelTag("head");
const isBody = isTopLevelTag("body");

const element = (name: string, children: readonly Node[]): Element => ({
  kind: "element",
  name,
  attrs: [],
  children,
});

/**
 * 任何深度有沒有 html 元素（RULE-034：5.3.7 往深處找，6.0 照舊）。
 * 用明確的堆疊走訪，深層巢狀不會堆疊溢位。
 */
const containsHtmlElement = (nodes: readonly Node[]): boolean => {
  const pending: (readonly Node[])[] = [nodes];
  for (let list = pending.pop(); list; list = pending.pop()) {
    for (const node of list) {
      if (node.kind !== "element") continue;
      if (node.name === "html") return true;
      if (node.children.length > 0) pending.push(node.children);
    }
  }
  return false;
};

/**
 * doctype 留在 html 外面（#82）：它前面、緊接在後面的註解也留在外面，這段的空白文字丟掉。
 * doctype 前面有元素或文字時瀏覽器本來就忽略它，照原本的做法包進 body。
 */
const isProlog = (node: Node): boolean =>
  node.kind === "comment" || isWhitespaceText(node);

const splitProlog = (
  nodes: readonly Node[],
): readonly [readonly Node[], readonly Node[]] => {
  const doctype = nodes.findIndex((node) => node.kind === "doctype");
  if (doctype === -1 || !nodes.slice(0, doctype).every(isProlog)) {
    return [[], nodes];
  }
  let end = doctype + 1;
  while (end < nodes.length && isProlog(nodes[end] as Node)) end++;
  return [
    nodes.slice(0, end).filter((node) => !isWhitespaceText(node)),
    nodes.slice(end),
  ];
};

/**
 * head / body 以外的內容照原本的順序放進 body（在 body 前面的放在 body 原有內容之前，後面的放在
 * 之後）；多出來的 head / body 拆開、內容放進 body。最上層的空白文字沒有意義，不放進去。
 */
const wrapIntoBase = (nodes: readonly Node[]): readonly Node[] => {
  if (containsHtmlElement(nodes)) return nodes;

  const [prolog, rest] = splitProlog(nodes);
  const head = rest.find(isHead);
  const body = rest.find(isBody);
  if (!head && !body) {
    return [...prolog, element("html", [element("body", rest)])];
  }

  const contents = (from: number, to: number): Node[] =>
    rest
      .slice(from, to)
      .filter((node) => node !== head && !isWhitespaceText(node))
      .flatMap((node): readonly Node[] =>
        isHead(node) || isBody(node) ? node.children : [node],
      );
  const bodyIndex = body ? rest.indexOf(body) : rest.length;
  const before = contents(0, bodyIndex);
  const after = contents(bodyIndex + 1, rest.length);

  // 多個 body 合成一個時，後面 body 的屬性接在後面：輸出時重複的屬性只留第一個，結果就和
  // 瀏覽器相同（第一個 body 已有的以它為準，沒有的補上，RULE-023）
  const extraBodyAttrs = rest
    .filter((node): node is Element => isBody(node) && node !== body)
    .flatMap((node) => node.attrs);
  const bodyTag: Element | undefined = body
    ? {
        ...body,
        attrs: [...body.attrs, ...extraBodyAttrs],
        children: [...before, ...body.children, ...after],
      }
    : before.length > 0
      ? element("body", before)
      : undefined;
  const children = [head, bodyTag].filter(
    (node): node is Element => node !== undefined,
  );
  return [...prolog, element("html", children)];
};

export function normalizeDocument(
  doc: Document,
  options: NormalizeOptions,
): Document {
  if (options.bodyLess) return doc;
  const children = wrapIntoBase(doc.children);
  return children === doc.children ? doc : { ...doc, children };
}
