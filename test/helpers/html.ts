// 用 parse5 模擬瀏覽器解析 HTML，比對「原 HTML」與「render 後的 HTML」
// （AI_NATIVE_SPEC.md §5 的安全修正與 #98、#99 的驗收方式）。
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

export interface ElementShape {
  readonly depth: number;
  readonly tag: string;
  readonly attrs: readonly (readonly [string, string])[];
}

function childrenOf(node: ParentNode): readonly ChildNode[] {
  return "content" in node ? node.content.childNodes : node.childNodes;
}

function textValue(node: ChildNode): string | undefined {
  return node.nodeName === "#text" && "value" in node ? node.value : undefined;
}

function walk(
  nodes: readonly ChildNode[],
  depth: number,
  visit: (node: ChildNode, depth: number) => void,
): void {
  for (const node of nodes) {
    visit(node, depth);
    if ("childNodes" in node) walk(childrenOf(node), depth + 1, visit);
  }
}

/** 元素結構（文件順序）：深度、標籤名稱、屬性（照原順序） */
export function elementsOf(html: string): ElementShape[] {
  const out: ElementShape[] = [];
  walk(parseFragment(html).childNodes, 0, (node, depth) => {
    if ("tagName" in node) {
      out.push({
        depth,
        tag: node.tagName,
        attrs: node.attrs.map((a) => [a.name, a.value] as const),
      });
    }
  });
  return out;
}

/** 文字內容（不含註解；script / style / textarea 的內容也算） */
export function textOf(html: string): string {
  let text = "";
  walk(parseFragment(html).childNodes, 0, (node) => {
    text += textValue(node) ?? "";
  });
  return text;
}

/** 第一個 tag 元素的文字內容；找不到時是 undefined */
export function textOfFirst(html: string, tag: string): string | undefined {
  let found: string | undefined;
  walk(parseFragment(html).childNodes, 0, (node) => {
    if (found === undefined && "tagName" in node && node.tagName === tag) {
      let text = "";
      walk(childrenOf(node), 0, (inner) => {
        text += textValue(inner) ?? "";
      });
      found = text;
    }
  });
  return found;
}

/** 第一個 tag 元素的屬性；找不到時是 undefined */
export function attrsOfFirst(
  html: string,
  tag: string,
): Record<string, string> | undefined {
  const element = elementsOf(html).find((e) => e.tag === tag);
  return element && Object.fromEntries(element.attrs);
}

/**
 * 只有 inline 內容時瀏覽器顯示的文字：文字內容的 ASCII 空白連在一起時算一個空格，頭尾的空白
 * 不顯示（CSS white-space: normal 的近似；不處理 block 元素與 pre）。F2 #98 的驗收用
 */
export function visibleTextOf(html: string): string {
  return textOf(html)
    .replaceAll(/[\t\n\f\r ]+/g, " ")
    .replace(/^ | $/g, "");
}
