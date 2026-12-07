// 元素的預設 display 分類表（REIMAGINED_ARCHITECTURE.md §6.3；F2 #98）。
//
// 來源：WHATWG HTML Living Standard 的 Rendering 一章（§15.3，UA stylesheet），
// https://html.spec.whatwg.org/multipage/rendering.html，2026-12-07 查證。
// 收錄 display 是 block、list-item、table-* 的元素（BLOCK_LEVEL），以及 display: none 的元素（HIDDEN）。
// h1～h6 在規範裡寫在較複雜的選擇器中，另外列入。
// br 不是 block，但它兩側的空白在行尾、行首，同樣不會顯示，所以也當成邊界。
//
// - 不在表裡的元素（含未知元素、Vue 元件、inline-block 的 button / input / select）當成 inline，
//   所以兩側的空白會保留。
// - 不考慮 class / style 改掉的 display；這個限制寫進 README。

const BLOCK_LEVEL: ReadonlySet<string> = new Set([
  // display: block
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "center",
  "dd",
  "details",
  "dialog",
  "dir",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "html",
  "legend",
  "listing",
  "main",
  "menu",
  "nav",
  "ol",
  "optgroup",
  "option",
  "p",
  "plaintext",
  "pre",
  "search",
  "section",
  "summary",
  "ul",
  "xmp",
  // display: list-item
  "li",
  // display: table、table-*
  "caption",
  "col",
  "colgroup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
]);

const HIDDEN: ReadonlySet<string> = new Set([
  "area",
  "base",
  "basefont",
  "datalist",
  "head",
  "link",
  "meta",
  "noembed",
  "noframes",
  "noscript",
  "param",
  "rp",
  "script",
  "style",
  "template",
  "title",
]);

/**
 * 空白在它旁邊不會顯示的元素：block 類（表裡的元素）與 br。其他元素（inline）回傳 false。
 * html parser 的元素名稱已是小寫；vue parser 照原樣比對（`Table` 是元件，不是 table）
 */
export function isBlockLevel(name: string): boolean {
  return BLOCK_LEVEL.has(name) || name === "br";
}

/** 預設不顯示的元素：判斷空白兩側的內容時略過它們（與註解相同） */
export function isHidden(name: string): boolean {
  return HIDDEN.has(name);
}
