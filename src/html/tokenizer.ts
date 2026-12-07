// HTML tokenizer（REIMAGINED_ARCHITECTURE.md §4.1、§4.2；RULE-004、RULE-015、RULE-031）。
//
// - 字元碼狀態機，語意照 hyntax 1.1.9 的 17 個 context 加上 legacy 的修補（Phase 1：與 5.3.7 逐案相同）。
// - Phase 4 的修正（F4、F7）在這裡做：標籤名稱只在 ASCII 空白、`/`、`>` 結束；結束標籤必須是 `</`
//   緊接 ASCII 字母；raw text 的結束標籤只認 ASCII 空白；`<!x>`、`<?x>`、`<![CDATA[` 是 bogus comment；
//   線性時間（SEC-003～005、007）。
// - 產生精簡的 token 陣列（Phase 1 可逐 token 對照 hyntax）；值用 slice 取，不逐字串接。
//
// 5.3.7 的「空白」分三種，不能混用：
// - 標籤裡的分隔：hyntax 只認 SPACE、LF、TAB（isTagSpace）
// - JS 正規式的 \s：開始標籤的名稱、raw text 的結束標籤（isJsSpace，含 CR、FF、NBSP、LS、PS…）
// - String#trim：結束標籤的名稱（與 \s 同一組字元）
//
// 文件結尾時，只有 data 狀態會送出累積的內容（文字）；其他狀態還沒送出的內容都丟掉（hyntax 只有
// data context 有 handleContentEnd）。

export type TokenType =
  | "text"
  | "open-tag-start"
  | "attribute-key"
  | "attribute-assignment"
  | "attribute-value-wrapper-start"
  | "attribute-value"
  | "attribute-value-wrapper-end"
  | "open-tag-end"
  | "close-tag"
  | "comment"
  | "doctype-start"
  | "doctype-attribute"
  | "doctype-end"
  | "raw-text";

export interface Token {
  readonly type: TokenType;
  /** 在原文中的起訖位移（end 不含） */
  readonly start: number;
  readonly end: number;
  /**
   * token 的值：open-tag-start / close-tag 是小寫的標籤名稱；attribute-key 是去掉前後 CR 的名稱；
   * comment 是註解內容；raw-text 是 script / style 的原樣內容；其他是原文片段
   */
  readonly value: string;
}

/**
 * HTML 的 ASCII 空白（TAB、LF、FF、CR、SPACE）。6.0 的標籤裡只有這五個字元是分隔（RULE-031 的
 * 6.0 處置、SEC-004）；LS、PS、NBSP 屬於名稱。
 */
export function isAsciiWhitespace(code: number): boolean {
  return (
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0c ||
    code === 0x0d ||
    code === 0x20
  );
}

const LT = 0x3c;
const GT = 0x3e;
const SLASH = 0x2f;
const BANG = 0x21;
const DASH = 0x2d;
const EQUALS = 0x3d;
const DOUBLE_QUOTE = 0x22;
const SINGLE_QUOTE = 0x27;
const CR = 0x0d;

/** hyntax 在標籤裡認得的空白：SPACE、LF、TAB */
const isTagSpace = (c: number): boolean =>
  c === 0x20 || c === 0x0a || c === 0x09;

/** JS 正規式的 \s（ECMAScript 的 WhiteSpace 與 LineTerminator） */
const isJsSpace = (c: number): boolean =>
  c === 0x20 ||
  (c >= 0x09 && c <= 0x0d) ||
  c === 0xa0 ||
  c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 ||
  c === 0x2029 ||
  c === 0x202f ||
  c === 0x205f ||
  c === 0x3000 ||
  c === 0xfeff;

/** 正規式的 \w：[A-Za-z0-9_] */
const isWordChar = (c: number): boolean =>
  (c >= 0x30 && c <= 0x39) ||
  (c >= 0x41 && c <= 0x5a) ||
  (c >= 0x61 && c <= 0x7a) ||
  c === 0x5f;

const DOCTYPE = "<!DOCTYPE";

const startsWithDoctype = (s: string, i: number): boolean =>
  s.length - i >= DOCTYPE.length &&
  s.slice(i, i + DOCTYPE.length).toUpperCase() === DOCTYPE;

/**
 * data 狀態裡 `<` 開頭、還沒決定是什麼的暫存：`<`、`<!`、`<!-`，以及 `<!DOCTYPE` 的前綴（不分大小寫）。
 * 下一個字讓它不再是前綴時，暫存連同那個字都算文字（`<<a>` 的第二個 `<` 不會開始標籤）。
 */
const isPendingPrefix = (s: string, from: number, to: number): boolean => {
  const length = to - from;
  if (length === 1) return true;
  if (s.charCodeAt(from + 1) !== BANG) return false;
  if (length === 2) return true;
  if (length === 3 && s.charCodeAt(from + 2) === DASH) return true;
  return (
    length < DOCTYPE.length &&
    s.slice(from, to).toUpperCase() === DOCTYPE.slice(0, length)
  );
};

/** 屬性名稱去掉前後的 CR（#74） */
const trimCr = (s: string): string => {
  let a = 0;
  let b = s.length;
  while (a < b && s.charCodeAt(a) === CR) a++;
  while (b > a && s.charCodeAt(b - 1) === CR) b--;
  return a === 0 && b === s.length ? s : s.slice(a, b);
};

/** 未加引號的屬性值去掉結尾的 CR（#74） */
const trimTrailingCr = (s: string): string => {
  let b = s.length;
  while (b > 0 && s.charCodeAt(b - 1) === CR) b--;
  return b === s.length ? s : s.slice(0, b);
};

const LINE_BREAKS = /[\r\u2028\u2029]/g;

/** 結束標籤的名稱：`</` 到 `>` 之間全部，CR、LS、PS 當空白（#74），trim 後轉小寫 */
const closeTagName = (s: string, from: number, to: number): string =>
  s.slice(from, to).replace(LINE_BREAKS, " ").trim().toLowerCase();

/** 註解的內容到 `-->` 或 `--!>` 為止；`<!-->` 與 `<!--->` 是空註解（RULE-004） */
const findCommentEnd = (
  s: string,
  contentStart: number,
): readonly [number, number] | undefined => {
  if (s.charCodeAt(contentStart) === GT)
    return [contentStart, contentStart + 1];
  if (
    s.charCodeAt(contentStart) === DASH &&
    s.charCodeAt(contentStart + 1) === GT
  ) {
    return [contentStart, contentStart + 2];
  }
  let i = s.indexOf("--", contentStart);
  while (i !== -1) {
    if (s.charCodeAt(i + 2) === GT) return [i, i + 3];
    if (s.charCodeAt(i + 2) === BANG && s.charCodeAt(i + 3) === GT)
      return [i, i + 4];
    i = s.indexOf("--", i + 1);
  }
  return undefined;
};

/** 到文件結尾都沒結束的註解：去掉最後的 `-`、`--`、`--!`（RULE-004） */
const UNTERMINATED_COMMENT_END = /--!?$|-$/;

/**
 * raw text（script / style）裡，從 `<` 開始的暫存在第一個 `>` 結束時，結尾是不是
 * `</name` + JS 空白 + `>`（名稱只比 ASCII 大小寫；hyntax 的 /<\/script\s*>/i）
 */
const endsWithRawClose = (
  s: string,
  from: number,
  gt: number,
  name: string,
): boolean => {
  let u = gt;
  while (u > from && isJsSpace(s.charCodeAt(u - 1))) u--;
  const start = u - name.length - 2;
  if (start < from) return false;
  if (s.charCodeAt(start) !== LT || s.charCodeAt(start + 1) !== SLASH)
    return false;
  for (let k = 0; k < name.length; k++) {
    let c = s.charCodeAt(start + 2 + k);
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    if (c !== name.charCodeAt(k)) return false;
  }
  return true;
};

export function tokenize(source: string): Token[] {
  const s = source;
  const n = s.length;
  const tokens: Token[] = [];
  const push = (type: TokenType, start: number, end: number, value: string) => {
    tokens.push({ type, start, end, value });
  };

  let i = 0;
  let textStart = 0;
  const flushText = (end: number) => {
    if (end > textStart) push("text", textStart, end, s.slice(textStart, end));
  };

  /** 開始標籤：回傳下一個位置；文件結尾時回傳 n */
  const scanTag = (lt: number): number => {
    let j = lt + 1;
    while (j < n) {
      const c = s.charCodeAt(j);
      if (c === GT || c === SLASH || isTagSpace(c)) break;
      j++;
    }
    if (j >= n) return n; // 名稱還沒結束就到結尾：整段丟掉
    // 名稱是 < 後面第一段非 \s 的字；後面的字不算名稱、也不算屬性（<a\u00a0href=x> 只剩 a）
    let e = lt + 1;
    while (e < j && !isJsSpace(s.charCodeAt(e))) e++;
    const name = s.slice(lt + 1, e).toLowerCase();
    push("open-tag-start", lt, j, name);

    // ATTRIBUTES
    for (;;) {
      if (j >= n) return n;
      const c = s.charCodeAt(j);
      if (c === GT || c === SLASH) break;
      if (isTagSpace(c)) {
        j++;
        continue;
      }
      if (c === EQUALS) {
        push("attribute-assignment", j, j + 1, "=");
        j++;
        // ATTRIBUTE_VALUE
        while (j < n && isTagSpace(s.charCodeAt(j))) j++;
        if (j >= n) return n;
        const q = s.charCodeAt(j);
        if (q === DOUBLE_QUOTE || q === SINGLE_QUOTE) {
          push("attribute-value-wrapper-start", j, j + 1, s[j] ?? "");
          const end = s.indexOf(q === DOUBLE_QUOTE ? '"' : "'", j + 1);
          if (end === -1) return n; // 值丟掉，屬性只剩名稱
          push("attribute-value", j + 1, end, s.slice(j + 1, end));
          push("attribute-value-wrapper-end", end, end + 1, s[end] ?? "");
          j = end + 1;
          continue;
        }
        if (q === GT || q === SLASH) continue; // 回到 ATTRIBUTES，這個字不吃掉（href=/x 只剩 href）
        let k = j + 1;
        while (k < n) {
          const d = s.charCodeAt(k);
          if (isTagSpace(d) || d === GT || d === SLASH) break;
          k++;
        }
        if (k >= n) return n;
        push("attribute-value", j, k, trimTrailingCr(s.slice(j, k)));
        j = k;
        continue;
      }
      // ATTRIBUTE_KEY
      let k = j + 1;
      while (k < n) {
        const d = s.charCodeAt(k);
        if (d === EQUALS || isTagSpace(d) || d === SLASH || d === GT) break;
        k++;
      }
      if (k >= n) return n;
      const key = trimCr(s.slice(j, k));
      if (key !== "") push("attribute-key", j, k, key); // 只有 CR 的名稱整個略過
      j = k;
    }

    // OPEN_TAG_END：到 > 為止，`/` 之後的字全部丟掉（<a/b> 的 b）
    const gt = s.indexOf(">", j);
    if (gt === -1) return n;
    push("open-tag-end", j, gt + 1, s.slice(j, gt + 1));
    return name === "script" || name === "style"
      ? scanRaw(name, gt + 1)
      : gt + 1;
  };

  /** script / style 的內容（hyntax 的 script-tag-content / style-tag-content） */
  const scanRaw = (name: string, contentStart: number): number => {
    let j = contentStart;
    for (;;) {
      const lt = s.indexOf("<", j);
      if (lt === -1 || lt + 1 >= n) return n; // 到結尾都沒結束：內容丟掉
      if (s.charCodeAt(lt + 1) !== SLASH) {
        j = lt + 2; // "<x" 兩個字都算內容（"<<" 的第二個 < 也不會開始結束標籤）
        continue;
      }
      // 從 </ 開始暫存到第一個 >；暫存的結尾是 </name\s*> 時結束，暫存本身不算內容
      const gt = s.indexOf(">", lt + 2);
      if (gt === -1) return n;
      if (endsWithRawClose(s, lt, gt, name)) {
        push("raw-text", contentStart, lt, s.slice(contentStart, lt));
        return gt + 1;
      }
      j = gt + 1;
    }
  };

  const scanDoctype = (from: number): number => {
    let j = from;
    // DOCTYPE_START：空白或 > 之前的字略過
    while (j < n && !isTagSpace(s.charCodeAt(j)) && s.charCodeAt(j) !== GT) j++;
    if (j >= n) return n; // 沒有送出 doctype-start：不建節點
    push(
      "doctype-start",
      from - DOCTYPE.length,
      j,
      s.slice(from - DOCTYPE.length, j),
    );
    for (;;) {
      if (j >= n) return n;
      const c = s.charCodeAt(j);
      if (c === GT) {
        push("doctype-end", j, j + 1, ">");
        return j + 1;
      }
      if (isTagSpace(c)) {
        j++;
        continue;
      }
      if (c === DOUBLE_QUOTE || c === SINGLE_QUOTE) {
        const end = s.indexOf(c === DOUBLE_QUOTE ? '"' : "'", j + 1);
        if (end === -1) return n;
        push("doctype-attribute", j + 1, end, s.slice(j + 1, end));
        j = end + 1;
        continue;
      }
      let k = j + 1;
      while (k < n && !isTagSpace(s.charCodeAt(k)) && s.charCodeAt(k) !== GT)
        k++;
      if (k >= n) return n;
      push("doctype-attribute", j, k, s.slice(j, k));
      j = k;
    }
  };

  // DATA
  while (i < n) {
    if (s.charCodeAt(i) !== LT) {
      i++;
      continue;
    }
    if (i + 1 >= n) break; // 結尾的 < 算文字
    const d = s.charCodeAt(i + 1);
    if (isWordChar(d)) {
      flushText(i);
      i = textStart = scanTag(i);
      continue;
    }
    if (d === SLASH) {
      flushText(i);
      const gt = s.indexOf(">", i + 2);
      if (gt === -1) {
        i = textStart = n; // 沒結束的結束標籤丟掉
        break;
      }
      push("close-tag", i, gt + 1, closeTagName(s, i + 2, gt));
      i = textStart = gt + 1;
      continue;
    }
    if (d === BANG) {
      if (s.startsWith("<!--", i)) {
        flushText(i);
        const contentStart = i + 4;
        const end = findCommentEnd(s, contentStart);
        if (end === undefined) {
          const value = s
            .slice(contentStart)
            .replace(UNTERMINATED_COMMENT_END, "");
          push("comment", i, n, value);
          i = textStart = n;
          break;
        }
        push("comment", i, end[1], s.slice(contentStart, end[0]));
        i = textStart = end[1];
        continue;
      }
      if (startsWithDoctype(s, i)) {
        flushText(i);
        i = textStart = scanDoctype(i + DOCTYPE.length);
        continue;
      }
    }
    // 還沒決定的暫存：一直是 <!-- 或 <!DOCTYPE 的前綴就繼續；對不上的那個字連同暫存算文字
    let j = i + 1;
    while (j < n && isPendingPrefix(s, i, j + 1)) j++;
    if (j >= n) break;
    i = j + 1;
  }
  flushText(n);
  return tokens;
}
