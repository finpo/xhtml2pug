// HTML tokenizer（REIMAGINED_ARCHITECTURE.md §4.1、§4.2；RULE-004、RULE-015、RULE-031）。
//
// - 字元碼狀態機，語意照 hyntax 1.1.9 的 17 個 context 加上 legacy 的修補（Phase 1：與 5.3.7 逐案相同）。
// - Phase 4 的修正（F4、F7）在這裡做：標籤名稱只在 ASCII 空白、`/`、`>` 結束；結束標籤必須是 `</`
//   緊接 ASCII 字母；raw text 的結束標籤只認 ASCII 空白；`<!x>`、`<?x>`、`<![CDATA[` 是 bogus comment；
//   線性時間（SEC-003～005、007）。
// - 產生精簡的 token 陣列（Phase 1 可逐 token 對照 hyntax）；值用 slice 取，不逐字串接。
//
// 5.3.7 的「空白」分三種：標籤裡的分隔只認 SPACE、LF、TAB；開始標籤的名稱與 raw text 的結束標籤
// 用 JS 正規式的 \s（含 NBSP、LS、PS）；結束標籤的名稱用 String#trim。F4 起一律照瀏覽器，只有 ASCII
// 空白（TAB、LF、FF、CR、SPACE）：標籤裡的分隔、名稱的結尾、raw text 結束標籤名稱後面的字元。
// 其他字元（NBSP、LS、PS…）屬於名稱，`<a`+NBSP+`href=x>` 是名稱含 NBSP 的元素，與瀏覽器相同。
// doctype 的欄位仍照 hyntax（輸出固定是 `doctype html`，不影響結果）。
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
   * token 的值：open-tag-start / close-tag 是小寫的標籤名稱；attribute-key 是屬性名稱；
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
const QUESTION = 0x3f;
const DASH = 0x2d;
const EQUALS = 0x3d;
const DOUBLE_QUOTE = 0x22;
const SINGLE_QUOTE = 0x27;

/** hyntax 在標籤裡認得的空白：SPACE、LF、TAB（F4 之後只剩 doctype 用） */
const isTagSpace = (c: number): boolean =>
  c === 0x20 || c === 0x0a || c === 0x09;

const isAsciiAlpha = (c: number): boolean =>
  (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);

/** 標籤名稱在這些字元結束（F4，SEC-004） */
const endsTagName = (c: number): boolean =>
  c === GT || c === SLASH || isAsciiWhitespace(c);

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
 * 結束標籤的名稱：`</` 後面到 ASCII 空白、`/`、`>` 為止，轉小寫（F4）。名稱後面到 `>` 的字略過
 * （瀏覽器當成屬性讀進來再丟掉）。5.3.7 用 `</` 到 `>` 之間 trim 後的全部，`</p x>` 不結束 p
 */
const closeTagName = (s: string, from: number, to: number): string => {
  let e = from;
  while (e < to && !endsTagName(s.charCodeAt(e))) e++;
  return s.slice(from, e).toLowerCase();
};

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

/** s 的 at 位置是不是 name（name 是小寫；只比 ASCII 大小寫） */
const matchesNameAt = (s: string, at: number, name: string): boolean => {
  for (let k = 0; k < name.length; k++) {
    let c = s.charCodeAt(at + k);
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

  /**
   * bogus comment（F4）：內容從 from 到 gt（`>` 的位置；-1 表示到文件結尾都沒有 `>`，內容到結尾）。
   * 回傳下一個位置
   */
  const bogusComment = (lt: number, from: number, gt: number): number => {
    const end = gt === -1 ? n : gt;
    push("comment", lt, gt === -1 ? n : gt + 1, s.slice(from, end));
    return gt === -1 ? n : gt + 1;
  };

  /** 開始標籤：回傳下一個位置；文件結尾時回傳 n */
  const scanTag = (lt: number): number => {
    let j = lt + 1;
    while (j < n && !endsTagName(s.charCodeAt(j))) j++;
    if (j >= n) return n; // 名稱還沒結束就到結尾：整段丟掉
    // F4（SEC-004）：名稱到 ASCII 空白、`/`、`>` 為止。5.3.7 在 JS 的 \s（含 NBSP、LS、PS）就截斷，
    // 後面的字不算名稱、也不算屬性
    const name = s.slice(lt + 1, j).toLowerCase();
    push("open-tag-start", lt, j, name);

    // ATTRIBUTES
    for (;;) {
      if (j >= n) return n;
      const c = s.charCodeAt(j);
      if (c === GT) break;
      // `/` 後面不是 `>` 時略過，後面的屬性照讀（F7，瀏覽器的 self-closing start tag 狀態）。
      // 5.3.7 在第一個 `/` 就結束標籤，`<input type=checkbox / checked>` 的 checked、`<a/b>` 的 b 不見
      if (c === SLASH && s.charCodeAt(j + 1) === GT) break;
      if (c === SLASH || isAsciiWhitespace(c)) {
        j++;
        continue;
      }
      if (c === EQUALS) {
        push("attribute-assignment", j, j + 1, "=");
        j++;
        // ATTRIBUTE_VALUE
        while (j < n && isAsciiWhitespace(s.charCodeAt(j))) j++;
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
        if (q === GT) continue; // 回到 ATTRIBUTES，屬性只剩名稱
        // 未加引號的值到 ASCII 空白或 `>` 為止，`/` 是值的一部分（F7，與瀏覽器相同）。
        // 5.3.7 在 `/` 結束，`href=/path` 只剩 href、`/` 之後的字被當成標籤結尾丟掉。
        // CR 是分隔（F4），#74 的「值結尾的 CR 去掉」不再需要
        let k = j + 1;
        while (k < n) {
          const d = s.charCodeAt(k);
          if (isAsciiWhitespace(d) || d === GT) break;
          k++;
        }
        if (k >= n) return n;
        push("attribute-value", j, k, s.slice(j, k));
        j = k;
        continue;
      }
      // ATTRIBUTE_KEY（CR 是分隔，#74 的「名稱去掉前後的 CR」不再需要）
      let k = j + 1;
      while (k < n) {
        const d = s.charCodeAt(k);
        if (d === EQUALS || isAsciiWhitespace(d) || d === SLASH || d === GT)
          break;
        k++;
      }
      if (k >= n) return n;
      push("attribute-key", j, k, s.slice(j, k));
      j = k;
    }

    // OPEN_TAG_END：`>` 或 `/>`（`/` 後面不是 `>` 的情況在上面略過了）
    const gt = s.indexOf(">", j);
    if (gt === -1) return n;
    push("open-tag-end", j, gt + 1, s.slice(j, gt + 1));
    return name === "script" || name === "style"
      ? scanRaw(name, gt + 1)
      : gt + 1;
  };

  /**
   * script / style 的內容：到 `</name` 後面接 ASCII 空白、`/`、`>` 的地方為止（name 不分 ASCII
   * 大小寫），結束標籤到下一個 `>`，與瀏覽器相同。
   * - F7：5.3.7（hyntax）從第一個 `</` 暫存到 `>`，暫存的結尾是結束標籤時從暫存的開頭切斷，
   *   `if(a</b) x()</script>` 只剩 `if(a`。
   * - F4（SEC-003）：名稱後面只認 ASCII 空白；5.3.7 的 \s 讓 `</script`+NBSP+`>` 也結束 script。
   * - 到結尾都沒有結束標籤（或結束標籤沒有 `>`）時內容丟掉（照 5.3.7）。
   */
  const scanRaw = (name: string, contentStart: number): number => {
    for (
      let lt = s.indexOf("</", contentStart);
      lt !== -1;
      lt = s.indexOf("</", lt + 2)
    ) {
      const after = lt + 2 + name.length;
      if (
        after < n &&
        matchesNameAt(s, lt + 2, name) &&
        endsTagName(s.charCodeAt(after))
      ) {
        const gt = s.indexOf(">", after);
        if (gt === -1) return n;
        push("raw-text", contentStart, lt, s.slice(contentStart, lt));
        return gt + 1;
      }
    }
    return n;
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
      // F4（M1）：`</` 緊接 ASCII 字母才是結束標籤。5.3.7 把 `</ textarea>` 也當成結束標籤，
      // render 回 HTML 後瀏覽器不會結束 textarea，後面的內容變成文字（mXSS）
      const c = s.charCodeAt(i + 2);
      if (i + 2 >= n) break; // 結尾的 `</` 算文字
      flushText(i);
      if (c === GT) {
        i = textStart = i + 3; // `</>` 整個忽略
        continue;
      }
      const gt = s.indexOf(">", i + 2);
      if (!isAsciiAlpha(c)) {
        i = textStart = bogusComment(i, i + 2, gt);
        continue;
      }
      if (gt === -1) {
        i = textStart = n; // 沒結束的結束標籤丟掉
        break;
      }
      push("close-tag", i, gt + 1, closeTagName(s, i + 2, gt));
      i = textStart = gt + 1;
      continue;
    }
    if (d === QUESTION) {
      flushText(i);
      i = textStart = bogusComment(i, i + 1, s.indexOf(">", i + 1));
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
      // F4（SEC-005）：其他的 `<!` 是 bogus comment（`<!x>`、`<![CDATA[x]]>`，以及到結尾都只是
      // `<!--`、`<!DOCTYPE` 前綴的 `<!-`、`<!DOC`）。5.3.7 當成文字輸出
      flushText(i);
      i = textStart = bogusComment(i, i + 2, s.indexOf(">", i + 2));
      continue;
    }
    // `<` 後面接其他字（空白、數字以外的符號…）：`<` 與下一個字都算文字（hyntax 的行為，保留）
    if (i + 2 > n) break;
    i += 2;
  }
  flushText(n);
  return tokens;
}
