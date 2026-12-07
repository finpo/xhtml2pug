// 元素的預設 display 分類表（REIMAGINED_ARCHITECTURE.md §6.3；F2 #98）。
//
// 來源：WHATWG HTML Living Standard 的 Rendering 一章（§15.3），收錄 display 為 block、list-item、
// table-*、none 的元素。表格內容與查證日期在 Phase 4 填入，並寫在這段註解裡
// （查證日期：尚未查證）。
//
// - 不在表裡的元素（含未知元素、Vue 元件）當成 inline，所以兩側的空白會保留。
// - 不考慮 class / style 改掉的 display；這個限制寫進 README。

import { notImplemented } from "../errors.ts";

/** 名稱是小寫的 HTML 元素名稱。表裡的元素回傳 true，其他（inline）回傳 false */
export function isBlockLevel(name: string): boolean {
  return notImplemented(
    `normalize/display.isBlockLevel(${JSON.stringify(name)})`,
  );
}
