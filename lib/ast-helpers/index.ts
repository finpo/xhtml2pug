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

const isWhitespaceText = (node: Nodes) =>
  node.node === Node.Text && node.value.trim() === "";

const isTopLevelTag =
  (name: string) =>
  (node: Nodes): node is Tag =>
    node.node === Node.Tag && node.name === name;

// doctype 與它前面的節點、緊接在後面的註解與空白留在 html 外面：瀏覽器裡它們是 document 的
// 子節點。原本 doctype 也被包進 body，render 成 <html><body><!DOCTYPE html>，瀏覽器忽略它、
// 頁面進入 quirks mode（#82）
const splitProlog = (nodes: Nodes[]): [Nodes[], Nodes[]] => {
  const doctype = nodes.findIndex((node) => node.node === Node.Doctype);
  if (doctype === -1) return [[], nodes];

  let end = doctype + 1;
  while (
    end < nodes.length &&
    (nodes[end].node === Node.Comment || isWhitespaceText(nodes[end]))
  ) {
    end++;
  }
  return [nodes.slice(0, end), nodes.slice(end)];
};

export const wrapIntoBase = (nodes: Nodes[]): Nodes[] => {
  if (findTag(nodes, "html")) return nodes;

  const [prolog, rest] = splitProlog(nodes);
  const head = rest.find(isTopLevelTag("head"));
  const body = rest.find(isTopLevelTag("body"));
  if (!head && !body) {
    return [...prolog, createTag("html", [createTag("body", rest)])];
  }

  // head / body 以外的內容放進 body：在 body 前面的放在 body 原有內容之前，後面的放在之後
  // （瀏覽器也是把它們放進 body）。原本有 head 沒有 body 時只留下 head，其他內容整個消失；
  // 有 body 時 body 以外的節點也被丟掉（#82）。最上層的空白文字沒有意義，不放進去
  const bodyIndex = body ? rest.indexOf(body) : rest.length;
  const others = (from: number, to: number) =>
    rest
      .slice(from, to)
      .filter((node) => node !== head && !isWhitespaceText(node));
  const before = others(0, bodyIndex);
  const after = others(bodyIndex + 1, rest.length);

  const bodyTag = body
    ? { ...body, children: [...before, ...body.children, ...after] }
    : before.length > 0
      ? createTag("body", before)
      : undefined;
  const children = [head, bodyTag].filter(
    (node): node is Nodes => node !== undefined,
  );
  return [...prolog, createTag("html", children)];
};
