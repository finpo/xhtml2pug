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

const TAG_SPACE = /[\t\n\f\r ]/;

/** Pug 的文字區塊（`script.`、`style.`、`script(type="x").`）：底下縮排更深的行是內容 */
const PUG_TEXT_BLOCK = /^[\w#.:-]*(?:\(.*\))?\.$/;

/**
 * 拿掉 Pug 的註解區塊：`//` 開頭的那一行與底下縮排更深的行。文字區塊裡 `//` 開頭的行是內容
 * （例如 script 裡的 JS 註解），照樣保留。結尾的換行不動
 */
function stripPugComments(output: string): string {
  const body = output.endsWith("\n") ? output.slice(0, -1) : output;
  const kept: string[] = [];
  let commentAt = -1; // 正在略過的註解區塊的縮排
  let textAt = -1; // 正在保留的文字區塊的縮排
  for (const line of body.split("\n")) {
    const content = line.trimStart();
    const indent = line.length - content.length;
    if (commentAt >= 0) {
      if (content === "" || indent > commentAt) continue;
      commentAt = -1;
    }
    if (textAt >= 0) {
      if (content === "" || indent > textAt) {
        kept.push(line);
        continue;
      }
      textAt = -1;
    }
    if (content.startsWith("//")) {
      commentAt = indent;
      continue;
    }
    if (content !== "." && PUG_TEXT_BLOCK.test(content)) textAt = indent;
    kept.push(line);
  }
  return kept.join("\n") + (body === output ? "" : "\n");
}

/**
 * F7 會改變結果的寫法（html parser）：開始標籤裡、引號外、後面不是 `>` 的 `/`，以及未加引號、
 * 含 `/` 的屬性值（`href=/x`、`src=a.png/>`）。script / style 裡的 `</x` 由 F3 的條件涵蓋
 */
function hasF7Slash(html: string): boolean {
  const n = html.length;
  for (let i = html.indexOf("<"); i !== -1; i = html.indexOf("<", i + 1)) {
    if (!/\w/.test(html[i + 1] ?? "")) continue;
    let j = i + 1;
    while (j < n && !/[\t\n\f\r />]/.test(html[j] as string)) j++;
    while (j < n && html[j] !== ">") {
      const c = html[j] as string;
      if (c === "/" && html[j + 1] !== ">") return true;
      if (c !== "=") {
        j++;
        continue;
      }
      j++;
      while (j < n && TAG_SPACE.test(html[j] as string)) j++;
      const q = html[j];
      if (q === '"' || q === "'") {
        const end = html.indexOf(q, j + 1);
        if (end === -1) break;
        j = end + 1;
        continue;
      }
      const start = j;
      while (j < n && !/[\t\n\f\r >]/.test(html[j] as string)) j++;
      if (html.slice(start, j).includes("/")) return true;
    }
  }
  return false;
}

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
    id: "F7",
    description:
      "合法 HTML 的資料遺失：未加引號的值可以含 `/`；標籤裡多餘的 `/` 略過；script / style 裡的 `</x` 是內容",
    affects: ({ html, options }) =>
      options["parser"] !== "vue" && hasF7Slash(html),
  },
  {
    id: "F8",
    description:
      "SEC-012：unescapedAttributes 的 `!=` 也把 `<`、`>` 寫成 `&lt;`、`&gt;`（瀏覽器與 Vue 解碼後屬性值相同）",
    normalize: (output, { options }) =>
      options["unescapedAttributes"] === true
        ? output.replaceAll("&lt;", "<").replaceAll("&gt;", ">")
        : output,
  },
  {
    id: "F2",
    description:
      "#98：inline 內容之間的空白輸出成一個空白（`| ` 行、`|  x`、`tag  x`、行尾空格）；block 元素開頭只有空白的同一行文字拿掉",
    // F2 只會：多出只有 `| ` 的行、文字前面多一個空格（`|  x`、標籤後的 `tag  x`）、行尾多或少空白。
    // 兩邊都抹平後應該相同：縮排之後連續的空格算一個（pre 以外的文字，瀏覽器本來就把它們顯示成
    // 一個；pre 的差異由 F1 的條件先歸類）
    normalize: (output) =>
      output
        .split("\n")
        .filter((line) => !/^[ \t]*\| $/.test(line))
        .map((line) => {
          const indent = (/^[ \t]*/.exec(line) as RegExpExecArray)[0];
          return (
            indent + line.slice(indent.length).replaceAll(/ {2,}/g, " ")
          ).trimEnd();
        })
        .join("\n"),
  },
  {
    id: "RULE-036",
    description:
      "#102：NODE_ENV=production 時 5.3.7 的 vue parser 丟掉註解（共用的 @vue/compiler-dom 載入 production build），6.0 一律保留",
    // 5.3.7 與 6.0 在同一個 process 共用 @vue/compiler-dom，無法讓 5.3.7 單獨用非 production 的 build；
    // 改成只在 production、vue parser 時抹平註解區塊。一般模式下註解照樣逐字比對
    normalize: (output, { options }) =>
      process.env["NODE_ENV"] === "production" && options["parser"] === "vue"
        ? stripPugComments(output)
        : output,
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
    const nextExpected = d.normalize(expected, parityCase);
    const nextActual = d.normalize(actual, parityCase);
    // 只記錄真的抹平了某一邊的項目
    if (nextExpected !== expected || nextActual !== actual) applied.push(d.id);
    expected = nextExpected;
    actual = nextActual;
    if (expected === actual) return applied.join("+");
  }
  return undefined;
}
