// 與 5.3.7 的差異分類（REIMAGINED_ARCHITECTURE.md §4.4 第 5 點、§8）。
//
// - Phase 1～3：與 5.3.7 逐案相同，這個清單必須是空的。唯一例外是 SEC-010（5.3.7 丟例外，
//   沒有輸出可以比），由 parity.ts 直接處理。
// - Phase 4：每一項刻意修正（F1～F8）一個 commit，並在這裡註冊。比對時出現任何分類不了的差異，
//   測試就失敗。差異以「修正項目」為單位列進 APPROVED_DIFFERENCES.md。
//
// 每一項用兩種方式說明差異（可以只有一種）：
// - affects：輸入含有這項修正會影響的寫法（例如 pre 元素）。粗略但不會漏
// - normalize：把這項修正造成的輸出差異抹平（兩邊都套用）；套用後相同，就是這項修正造成的
// 一個案例可能同時受好幾項修正影響：先看 affects，再依序套用所有 normalize。

export interface ParityCase {
  readonly html: string;
  readonly options: Readonly<Record<string, unknown>>;
  /** 5.3.7 的輸出；丟錯時是 "<錯誤類別>: <訊息>" */
  readonly expected: string;
  /** 6.0 的輸出；丟錯時是 "<錯誤類別>: <訊息>" */
  readonly actual: string;
}

export interface ApprovedDifference {
  /** 修正項目，例如 "F1"（#99 pre / textarea / listing、NBSP） */
  readonly id: string;
  readonly description: string;
  readonly affects?: (parityCase: ParityCase) => boolean;
  readonly normalize?: (output: string, parityCase: ParityCase) => string;
}

/** JS 的 String#trim 會去、HTML 不算空白的字元（VT、NBSP、各種 Unicode 空白、LS、PS、BOM） */
const NON_ASCII_JS_SPACE =
  /[\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/;

/** F4 會改變結果的寫法（html parser） */
const F4_PATTERNS: readonly RegExp[] = [
  /<\/(?![A-Za-z])/, // `</` 後面不是字母（含文件結尾的 `</`）
  /<!(?!--)(?!doctype)/i, // `<!x>`、`<![CDATA[`、到結尾的 `<!-`
  /<\?/, // `<?xml …?>`
  /<\/[A-Za-z][^>]*[\t\n\f\r /][^>]*>/, // 結束標籤的名稱後面還有字（`</p x>`、`</p/>`）
  /[\f\r]/, // 5.3.7 的標籤裡 CR、FF 不是分隔
  NON_ASCII_JS_SPACE, // 5.3.7 的名稱在 NBSP、LS、PS 等截斷
];

export const APPROVED_DIFFERENCES: readonly ApprovedDifference[] = [
  {
    id: "F1",
    description:
      "#99：pre / textarea / listing 的文字原樣輸出；trim 只去 ASCII 空白（NBSP、BOM 等是內容）",
    affects: ({ html }) =>
      /<(pre|textarea|listing)[\s/>]/i.test(html) ||
      NON_ASCII_JS_SPACE.test(html),
  },
  {
    id: "F3",
    description:
      "RULE-024：script / style 只去掉頭尾的空白行與共同縮排，保留相對縮排；只有空白時沒有內容",
    affects: ({ html }) => /<(script|style)[\s/>]/i.test(html),
  },
  {
    id: "F4",
    description:
      "SEC-003～005、M1：標籤只認 ASCII 空白；`</` 緊接字母才是結束標籤；`<!x>`、`<?x>` 是 bogus comment",
    affects: ({ html, options }) =>
      options["parser"] !== "vue" && F4_PATTERNS.some((p) => p.test(html)),
  },
  {
    id: "F2",
    description:
      "#98：inline 內容之間的空白輸出成一個空白（`| ` 行、`|  x`、行尾空格）；block 元素開頭只有空白的同一行文字拿掉",
    // F2 只會：多出只有 `| ` 的行、`|` 後面多一個空格、行尾多或少空白。兩邊都抹平後應該相同
    normalize: (output) =>
      output
        .split("\n")
        .filter((line) => !/^[ \t]*\| $/.test(line))
        .map((line) => line.replace(/^([ \t]*\|) {2}/, "$1 ").trimEnd())
        .join("\n"),
  },
];

/** 回傳能解釋這個差異的修正項目（多項時以 + 連接）；沒有任何一項能解釋時是 undefined */
export function classifyDifference(parityCase: ParityCase): string | undefined {
  const affected = APPROVED_DIFFERENCES.filter((d) => d.affects?.(parityCase));
  if (affected.length > 0) return affected.map((d) => d.id).join("+");

  let expected = parityCase.expected;
  let actual = parityCase.actual;
  const applied: string[] = [];
  for (const d of APPROVED_DIFFERENCES) {
    if (!d.normalize) continue;
    expected = d.normalize(expected, parityCase);
    actual = d.normalize(actual, parityCase);
    applied.push(d.id);
    if (expected === actual) return applied.join("+");
  }
  return undefined;
}
