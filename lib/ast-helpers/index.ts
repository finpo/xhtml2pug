import { Node, Nodes, Tag } from "../models";

const findTag = (nodes: Nodes[], tagName: string): Tag | undefined => {
  return nodes.find((node) => {
    if (node.node === Node.Tag && node.name === tagName) {
      return node;
    }

    if (node.node === Node.Tag && node.children) {
      return findTag(node.children, tagName);
    }
    return undefined;
  }) as Tag | undefined;
};

const createTag = (name: string, children: Nodes[]) =>
  ({ node: Node.Tag, name, children, attrs: [] }) as Nodes;

// 只看 ASCII 空白（HTML 的空白）：NBSP 這類字元是內容
const isWhitespaceText = (node: Nodes) =>
  node.node === Node.Text && /^[ \t\n\f\r]*$/.test(node.value);

const isTopLevelTag =
  (name: string) =>
  (node: Nodes): node is Tag =>
    node.node === Node.Tag && node.name === name;

// doctype 留在 html 外面：原本 doctype 也被包進 body，render 成 <html><body><!DOCTYPE html>，
// 瀏覽器忽略它、頁面進入 quirks mode（#82）。它前面、緊接在後面的註解也留在外面（瀏覽器裡
// 是 document 的子節點），這段的空白文字沒有意義、拿掉（不然空行會輸出成 | ）。
// doctype 前面有元素或文字時瀏覽器本來就忽略它，照原本的做法包進 body
const splitProlog = (nodes: Nodes[]): [Nodes[], Nodes[]] => {
  const isProlog = (node: Nodes) =>
    node.node === Node.Comment || isWhitespaceText(node);
  const doctype = nodes.findIndex((node) => node.node === Node.Doctype);
  if (doctype === -1 || !nodes.slice(0, doctype).every(isProlog)) {
    return [[], nodes];
  }

  let end = doctype + 1;
  while (end < nodes.length && isProlog(nodes[end])) end++;
  return [
    nodes.slice(0, end).filter((node) => !isWhitespaceText(node)),
    nodes.slice(end),
  ];
};

/**
 * 預設選項（bodyLess false）且輸入沒有 <html> 時包進 html > body。只找最上層的 head / body：
 * 原本用 findTag 往深處找，<div><body>…</body></div> 會把外層的 div 當成 body，其他內容也被丟掉。
 *
 * head / body 以外的內容照原本的順序放進 body（在 body 前面的放在 body 原有內容之前，後面的放在
 * 之後）：原本有 head 沒有 body 時只留下 head、其他內容整個消失，有 body 時 body 以外的節點也被
 * 丟掉（#82）。多出來的 head / body 拆開、內容放進 body（瀏覽器會合併多個 body）。這是簡化：
 * 瀏覽器會把 head 外面的 script、meta 等放進 head，把 body 外面的註解放在 body 外面；這裡一律
 * 放進 body，內容與順序不變。最上層的空白文字沒有意義，不放進去
 */
export const wrapIntoBase = (nodes: Nodes[]): Nodes[] => {
  if (findTag(nodes, "html")) return nodes;

  const [prolog, rest] = splitProlog(nodes);
  const head = rest.find(isTopLevelTag("head"));
  const body = rest.find(isTopLevelTag("body"));
  if (!head && !body) {
    return [...prolog, createTag("html", [createTag("body", rest)])];
  }

  const contents = (from: number, to: number) =>
    rest
      .slice(from, to)
      .filter((node) => node !== head && !isWhitespaceText(node))
      .flatMap((node): Nodes[] =>
        isTopLevelTag("head")(node) || isTopLevelTag("body")(node)
          ? node.children
          : [node],
      );
  const bodyIndex = body ? rest.indexOf(body) : rest.length;
  const before = contents(0, bodyIndex);
  const after = contents(bodyIndex + 1, rest.length);

  // 多個 body 合成一個時，後面 body 的屬性接在後面：compile-attrs 的 dedupeAttrs 保留第一個
  // 出現的同名屬性，結果就和瀏覽器相同（第一個 body 已有的以它為準，沒有的補上）
  const extraBodyAttrs = rest
    .filter((node): node is Tag => isTopLevelTag("body")(node) && node !== body)
    .flatMap((node) => node.attrs);
  const bodyTag = body
    ? {
        ...body,
        attrs: [...body.attrs, ...extraBodyAttrs],
        children: [...before, ...body.children, ...after],
      }
    : before.length > 0
      ? createTag("body", before)
      : undefined;
  const children = [head, bodyTag].filter(
    (node): node is Nodes => node !== undefined,
  );
  return [...prolog, createTag("html", children)];
};
