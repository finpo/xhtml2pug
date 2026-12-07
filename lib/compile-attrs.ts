import { Attr, CompileOptions } from "./models";

export const wrapAttrs = (str?: string) => (str ? `(${str})` : "");

const allowValue = (str: string) => !/[{}_]/.test(str);

const BACKSLASH = String.fromCharCode(92);
const TAB = String.fromCharCode(9);
const CARRIAGE_RETURN = String.fromCharCode(13);

/**
 * 看不見、或看起來跟一般空白一樣的字元（#72）。屬性值照 HTML 規範解碼（#56、#64）後，&nbsp;、
 * &#x200B; 這類 entity 都會變成這種字元：
 * - 屬性值裡寫成 \uXXXX，Pug 原始碼看得出來，render 結果不變
 * - 屬性名稱沒辦法跳脫，有這些字元的名稱不輸出（雙向文字的控制字元能讓原始碼看起來跟實際內容
 *   不同，Trojan Source）
 *
 * 不含 ZWJ / ZWNJ（U+200C、U+200D）：emoji 組合（家庭 emoji 的人物之間就是 ZWJ）與波斯文、印度
 * 文字要用到；全形空白（U+3000）在中日文裡常見、看得出來；Hangul filler、CGJ 是文字的一部分。
 * 只處理 BMP 的字元（逐個 UTF-16 code unit 比對），emoji 旗幟用的 tag 字元等不受影響。
 */
export const INVISIBLE_RANGES: ReadonlyArray<
  readonly [number, number]
> = [
  [0x00, 0x08], // C0 控制字元（Tab、換行、CR 另外處理）
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x9f], // DEL、C1 控制字元
  [0xa0, 0xa0], // NBSP
  [0xad, 0xad], // soft hyphen
  [0x061c, 0x061c], // Arabic letter mark
  [0x1680, 0x1680], // Ogham space mark
  [0x180e, 0x180e], // Mongolian vowel separator
  [0x2000, 0x200b], // 各種寬度的空白、零寬空白
  [0x200e, 0x200f], // LRM、RLM
  [0x2028, 0x202f], // 行 / 段落分隔字元、雙向文字的嵌入與覆寫、窄 NBSP
  [0x205f, 0x206f], // 數學用空白、word joiner、看不見的運算子、雙向文字的隔離、已棄用的格式字元
  [0xfeff, 0xfeff], // BOM
  [0xfff9, 0xfffb], // interlinear annotation
];

const INVISIBLE = new Set<number>();
for (const [from, to] of INVISIBLE_RANGES) {
  for (let code = from; code <= to; code++) INVISIBLE.add(code);
}

const unicodeEscape = (code: number) =>
  BACKSLASH + "u" + code.toString(16).padStart(4, "0");

/**
 * 引號字串裡要跳脫的字元 → 跳脫後的寫法（引號本身另外處理：只跳脫用來包字串的那一種）。
 * 反斜線與 CR 是正確性所必需：反斜線會和後面的字組成跳脫，原樣的 CR 會被 Pug 換成換行。
 * 其他（Tab 與看不見的字元）原樣寫進去 render 結果也對，跳脫只是讓 Pug 原始碼看得出來。
 */
const QUOTED_ESCAPES: Record<string, string> = {
  [BACKSLASH]: BACKSLASH + BACKSLASH,
  [CARRIAGE_RETURN]: BACKSLASH + "r",
  [TAB]: BACKSLASH + "t",
};
for (const code of INVISIBLE) {
  QUOTED_ESCAPES[String.fromCharCode(code)] = unicodeEscape(code);
}

/**
 * 把字寫成 JS 字串：反斜線、用來包字串的那種引號都要跳脫，不然 JS 會把反斜線加字母的寫法吃掉，
 * 結尾的反斜線還會把收尾的引號變成字串的一部分。CR 與行分隔字元在 Pug / 舊版 JS 裡等於換行，也要跳脫。
 */
const toQuotedString = (str: string, quote: '"' | "'") =>
  quote +
  str
    .split("")
    .map((char) =>
      char === quote ? BACKSLASH + char : (QUOTED_ESCAPES[char] ?? char)
    )
    .join("") +
  quote;

/**
 * 有換行的值用模板字串保留換行；反斜線、反引號、`${`（模板字串的插值）前面補反斜線。
 * CR 與行分隔字元跟引號字串一樣寫成跳脫：Pug 會把原樣的 CR 換成換行，值就變了。
 */
const toTemplateString = (str: string) =>
  "`" +
  str
    .split("")
    .map((char) => (char === "`" ? BACKSLASH + char : (QUOTED_ESCAPES[char] ?? char)))
    .join("")
    .split("${")
    .join(BACKSLASH + "${") +
  "`";

/**
 * HTML 裡的字寫進 Pug 之後只能是資料。`#id`、`.class` 簡寫的位置沒有引號可以包，
 * 只有 Pug 認得的單純識別字才照寫；其他的（括號、點、空白…）會被 Pug 當成後面的語法，
 * 例如 `#x(onclick=alert(1))` 的括號就是屬性、裡面是會執行的 JS。
 */
const isShorthandId = (str: string) => /^[\w-]+$/.test(str);

const isShorthandClass = (str: string) => /^-{0,2}[_a-zA-Z][\w-]*$/.test(str);

const isPlainTagName = (str: string) => /^\w(?:[-:\w]*\w)?$/.test(str);

/**
 * Pug 會先把這些字開頭的一行當成自己的語法（`if`、`each`、`include`…），輪不到標籤：
 * `<if>x()</if>` 照寫成 `if x()` 就是一個會執行的條件式。`doctype` 連後面接別的字也算。
 */
const PUG_KEYWORD =
  /^(?:(?:if|unless|else|each|for|while|case|when|default|extends?|include|mixin|block|append|prepend|yield)(?!\w)|doctype)/;

/** 標籤名稱：單純的識別字照寫；其他的改用 Pug「標籤名稱是運算式」的寫法，名稱放在字串裡 */
export const compileTagName = (name: string) =>
  isPlainTagName(name) && !PUG_KEYWORD.test(name)
    ? name
    : `#{${toQuotedString(name, '"')}}`;

/** 可以不加引號直接寫的屬性名稱字元：英數、HTML 與常見框架會用到的符號、非 ASCII 的字 */
const ASCII_ATTR_NAME_CHAR = /^[A-Za-z0-9_\-:.@#$*%|?()[\]{}]$/;

/** 控制字元與看不見的字元（含行分隔字元、BOM、NBSP、雙向文字的控制字元）：不管有沒有引號都不該出現在名稱裡 */
const isUnprintable = (code: number) => code < 0x20 || INVISIBLE.has(code);

const isAttrNameChar = (char: string) => {
  const code = char.charCodeAt(0);
  return code < 0x80 ? ASCII_ATTR_NAME_CHAR.test(char) : !isUnprintable(code);
};

/**
 * 屬性之間不用逗號分隔時，Pug 會把「值後面的空白加運算符號」當成同一個運算式繼續讀：
 * `a="x" [f()]="y"` 的 `[f()]` 會被執行。只有這些字元開頭的名稱不會被接上去。
 */
const isSafeNameStart = (char: string) =>
  char.charCodeAt(0) < 0x80 ? /^[A-Za-z0-9_:@#$]$/.test(char) : true;

const UNQUOTABLE_NAME_CHARS = [BACKSLASH, `"`, " ", "=", ">", "/"];

const BRACKET_PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const hasBalancedBrackets = (str: string) => {
  const stack: string[] = [];
  for (const char of str.split("")) {
    if (char === "(" || char === "[" || char === "{") stack.push(char);
    else if (char in BRACKET_PAIRS && stack.pop() !== BRACKET_PAIRS[char])
      return false;
  }
  return stack.length === 0;
};

/**
 * 屬性名稱的寫法：
 * - 由上面那些字元組成、括號成對的名稱照寫（`@click`、`:href`、`#default`、`*ngIf`、`[(ngModel)]`、`?disabled`）。
 * - 其他的（帶 `!`、`,`、`+`、不成對的括號，或不用逗號分隔時以運算符號開頭）加引號，
 *   Pug 會把引號裡的字照字面當名稱。
 * - 引號也包不住的不輸出（回 null）：
 *   - 空字串、帶控制字元或行分隔字元。
 *   - 帶雙引號或反斜線：屬性沒有值、或值不是常數時，Pug 產生的程式是 `pug.attr("名稱", …)`，
 *     名稱原樣放在雙引號的 JS 字串裡，名稱裡的雙引號會把字串結束、後面的字變成程式。
 *   - 帶空白、`=`、`>`、`/`：Pug 把名稱原樣寫進 HTML，這些字元會讓一個屬性變成好幾個。
 *     正常的 HTML 屬性名稱不會有這些字元，只有「沒有名稱、只有值」的寫法會把值當成名稱帶進來。
 */
const compileAttrName = (name: string, attrSep: string) => {
  if (name === "") return null;
  const chars = name.split("");
  if (
    chars.every(isAttrNameChar) &&
    hasBalancedBrackets(name) &&
    (attrSep.includes(",") || isSafeNameStart(chars[0]))
  )
    return name;
  if (chars.some((char) => UNQUOTABLE_NAME_CHARS.includes(char) || isUnprintable(char.charCodeAt(0))))
    return null;
  return name.includes(`'`) ? `"${name}"` : `'${name}'`;
};

/**
 * 同名的屬性只留第一個（HTML 的規則）；Pug 遇到重複的名稱會編譯失敗。
 * HTML 的屬性名稱不分大小寫（`ID` 與 `id` 是同一個），vue 的樣板分大小寫。
 * HTML 只把英文字母當成不分大小寫，所以不用 `toLowerCase()`（它連其他文字的大寫也會轉）。
 */
const dedupeAttrs = (attrs: Attr[], parser: CompileOptions["parser"]) => {
  const seen = new Set<string>();
  return attrs.filter(({ key }) => {
    const name =
      parser === "html"
        ? key.replace(/[A-Z]/g, (char) => char.toLowerCase())
        : key;
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
};

export const formatAttrsForTag = (attrs: Attr[], options: CompileOptions) =>
  dedupeAttrs(attrs, options.parser).reduce<{
    className: string;
    id: string;
    attrs: Attr[];
  }>(
    (acc, { key, value }) => {
      if (key === "id" && value && allowValue(value) && isShorthandId(value)) {
        return {
          ...acc,
          id: value,
        };
      }
      if (
        key === "class" &&
        value &&
        allowValue(value) &&
        !options.inlineCSS &&
        value.split(" ").every(isShorthandClass)
      ) {
        return {
          ...acc,
          className: value,
        };
      }
      // 直接加進同一個陣列：每次 concat 一份新的，屬性很多時是平方時間
      acc.attrs.push({ key, value });
      return acc;
    },
    { className: "", id: "", attrs: [] }
  );

const wrapInQuotes = (
  str: string | undefined,
  options: Pick<CompileOptions, "doubleQuotes" | "unescapedAttributes">
) => {
  if (str === undefined) return null;
  // `!=` 的值 Pug 不跳脫、直接放進 `"…"`：值裡的雙引號會把屬性提早結束，後面的字變成別的屬性
  const value = options.unescapedAttributes
    ? str.split(`"`).join("&quot;")
    : str;
  if (/\n/.test(value)) return toTemplateString(value);
  if (options.doubleQuotes && !value.includes(`"`))
    return toQuotedString(value, `"`);
  return toQuotedString(value, `'`);
};

/**
 * 沒有值的 class / style 寫成空字串（#95）：照布林屬性寫成 div(class) 的話，Pug 對這兩個屬性的
 * 特別處理會 render 成 class="true"（元素多了一個叫 true 的 class）。空字串時 Pug 省略它們，
 * class 清單與樣式都是空的，與瀏覽器解析 <div class> 的結果相同。Pug 只特別處理小寫的名稱
 */
const VALUE_REQUIRED = ["class", "style"];

export const compileAttrs = (attrs: Attr[], options: CompileOptions) =>
  dedupeAttrs(attrs, options.parser)
    .map(({ key, value }) => {
      const name = compileAttrName(key, options.attrSep);
      if (name === null) return null;
      const v =
        value === undefined && VALUE_REQUIRED.includes(key) ? "" : value;
      return [name, wrapInQuotes(v, options)]
        .filter((str) => str != null)
        .join(`${options.unescapedAttributes ? "!=" : "="}`);
    })
    .filter((str) => str != null)
    .join(options.attrSep);
