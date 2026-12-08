// 屬性值解碼與文字編碼（RULE-002、RULE-003、RULE-016）。
//
// - 解碼用 entities 9 的 decodeHTMLAttribute（REIMAGINED_ARCHITECTURE.md §3：20 萬筆實測與 5.3.7
//   相同，超長數字參照也相同，所以 legacy 的「縮短位數」拿掉）。
// - 編碼自己寫：`& < > " '`，既有的字元參照照原樣保留，不認得的名稱（`&foo;`）當成裸 &。
// - 不匯入任何 `node:` 模組（瀏覽器打包可用）。
import { decodeHTML, decodeHTMLAttribute } from "entities/decode";

/**
 * 屬性值依 HTML 屬性規則解碼 entity（RULE-016）。
 * 超長數字參照（`&#` + 320 個 0 + `65;` 等）的結果須與 5.3.7 相同，不丟 RangeError（RULE-003）。
 * unescapedAttributes 時不呼叫這個函式，保留原始字串。
 */
export function decodeAttributeValue(raw: string): string {
  return raw.includes("&") ? decodeHTMLAttribute(raw) : raw;
}

const SPECIAL = /[&<>"']/;
const SPECIAL_GLOBAL = /[&<>"']/g;
const REPLACEMENT: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const encodeSpecial = (s: string): string =>
  SPECIAL.test(s) ? s.replace(SPECIAL_GLOBAL, (c) => REPLACEMENT[c] ?? c) : s;

// &# 後面接數字、&#x 後面接十六進位數字，照規範一定是字元參照
const NUMERIC_REF = /^&#(?:[0-9]|[xX][0-9a-fA-F])/;
const AMPERSAND = 38;

/**
 * 切成每段都以 & 開頭（第一段除外）、一段只有一個 &：decodeHTML（文字內容的規則，含沒分號的舊式
 * entity）有解碼出東西，就表示開頭的 & 是字元參照，保留原樣（#55）；不先解碼再編碼，才能保留原本
 * 的寫法（&nbsp; 不會變成看不見的 NBSP，&#169; 不會變成 ©）。
 */
const isCharRef = (chunk: string): boolean =>
  NUMERIC_REF.test(chunk) || decodeHTML(chunk) !== chunk;

/**
 * 文字內容的 HTML entity 編碼（RULE-002）：
 * `Tom &amp; Jerry & <Friends> &copy 2024 &#x1F600; &foo;` →
 * `Tom &amp; Jerry &amp; &lt;Friends&gt; &copy 2024 &#x1F600; &amp;foo;`
 */
export function encodeText(text: string): string {
  if (!SPECIAL.test(text)) return text;
  let out = "";
  let from = 0;
  for (;;) {
    const next = text.indexOf("&", from + 1);
    const chunk = next === -1 ? text.slice(from) : text.slice(from, next);
    out +=
      chunk.charCodeAt(0) === AMPERSAND && isCharRef(chunk)
        ? "&" + encodeSpecial(chunk.slice(1))
        : encodeSpecial(chunk);
    if (next === -1) return out;
    from = next;
  }
}
