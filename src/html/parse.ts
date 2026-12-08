// HTML 建樹（REIMAGINED_ARCHITECTURE.md §4.3；RULE-030）：照 hyntax 的 construct-tree。
//
// 1. 開始標籤建立節點，加進目前節點的子節點。
// 2. VOID_ELEMENTS 沒有子節點；`<div/>` 不算自我關閉。
// 3. 結束標籤名稱等於目前節點才關閉，否則忽略；不關閉祖先；最上層的結束標籤一律忽略。
// 4. 被忽略的結束標籤兩側的文字是兩個 Text，不合併（`<p>a</x>b</p>` → `p a` 加 `| b`）。
// 5. doctype 在任何位置都建成節點；script / style 建成 RawText。
// 6. 查表不經過物件原型：`<constructor>`、`<__proto__>` 照常轉換（SEC-010）。
// 屬性：只有值、沒有名稱時值當成名稱（`<a ="x" b>` → `a(x, b)`）；值依 ParseOptions 解碼（RULE-016）。
import type { Attribute, Document, Node } from "../ast.ts";
import { decodeAttributeValue } from "../entities.ts";
import type { ParseOptions } from "../options.ts";
import { tokenize } from "./tokenizer.ts";

/** §4.3 的 15 個 void 元素 */
export const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

/** 建樹時可以改的節點；建完之後當成 readonly 的 ast 型別交出去 */
interface MutableAttribute {
  name?: string;
  value?: string;
}
interface OpenElement {
  kind: "element";
  name: string;
  attrs: Attribute[];
  children: Node[];
}
interface OpenRawText {
  kind: "raw";
  name: "script" | "style";
  attrs: Attribute[];
  value: string;
}
type OpenNode = OpenElement | OpenRawText;

export function parseHtml(source: string, options: ParseOptions): Document {
  const root: Node[] = [];
  const stack: OpenNode[] = [];
  const containerOf = (): Node[] => {
    const top = stack[stack.length - 1];
    // raw text 不會有子節點：tokenizer 在 raw text 裡不送出其他 token
    return top?.kind === "element" ? top.children : root;
  };

  // 開始標籤的屬性：照 hyntax 的 attribute / attribute-value 規則組合
  let pending: MutableAttribute[] | undefined;
  let current: MutableAttribute | undefined;
  let opened: OpenNode | undefined;
  let doctypeAttrs: Attribute[] | undefined;

  const finishAttrs = () => {
    if (!opened || !pending) return;
    const attrs = opened.attrs;
    for (const a of pending) {
      if (a.name === undefined) {
        // 只有值、沒有名稱：原始的值當名稱（不解碼）
        attrs.push({ name: a.value ?? "" });
      } else if (a.value === undefined) {
        attrs.push({ name: a.name });
      } else {
        attrs.push({
          name: a.name,
          value: options.decodeAttributes
            ? decodeAttributeValue(a.value)
            : a.value,
        });
      }
    }
    pending = undefined;
    current = undefined;
  };

  for (const token of tokenize(source)) {
    switch (token.type) {
      case "text":
        containerOf().push({ kind: "text", value: token.value });
        break;
      case "open-tag-start": {
        const name = token.value;
        const node: OpenNode =
          name === "script" || name === "style"
            ? { kind: "raw", name, attrs: [], value: "" }
            : { kind: "element", name, attrs: [], children: [] };
        containerOf().push(node);
        stack.push(node);
        opened = node;
        pending = [];
        current = undefined;
        break;
      }
      case "attribute-key":
        if (
          !current ||
          current.name !== undefined ||
          current.value !== undefined
        ) {
          current = {};
          pending?.push(current);
        }
        current.name = token.value;
        break;
      case "attribute-assignment":
        if (!current || current.value !== undefined) {
          current = {};
          pending?.push(current);
        }
        break;
      case "attribute-value":
        if (current) current.value = token.value;
        break;
      case "open-tag-end": {
        finishAttrs();
        const top = stack[stack.length - 1];
        if (top?.kind === "element" && VOID_ELEMENTS.has(top.name)) stack.pop();
        break;
      }
      case "raw-text": {
        const top = stack.pop();
        if (top?.kind === "raw") top.value = token.value;
        break;
      }
      case "close-tag": {
        const top = stack[stack.length - 1];
        if (top?.kind === "element" && top.name === token.value) stack.pop();
        break;
      }
      case "comment":
        containerOf().push({ kind: "comment", value: token.value });
        break;
      case "doctype-start":
        doctypeAttrs = [];
        containerOf().push({ kind: "doctype", attrs: doctypeAttrs });
        break;
      case "doctype-attribute":
        // doctype 的屬性只有值；照 5.3.7 以值當名稱保留原文（不影響輸出，RULE-026）
        doctypeAttrs?.push({ name: token.value });
        break;
      default:
        break;
    }
  }
  // 文件結尾時還在開始標籤裡：已送出的屬性照樣留下（<p class="x → p(class="")）
  finishAttrs();

  return {
    children: root,
    attrNamesCaseInsensitive: true,
    trimTextLines: false,
    whitespaceCondensed: false,
  };
}
