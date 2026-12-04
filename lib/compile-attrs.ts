import { Attr, CompileOptions } from "./models";

export const wrapAttrs = (str?: string) => (str ? `(${str})` : "");

const allowValue = (str: string) => !/[{}_]/.test(str);

/**
 * HTML 裡的字寫進 Pug 之後只能是資料。`#id`、`.class` 簡寫與標籤名稱的位置沒有引號可以包，
 * 只有 Pug 認得的單純識別字才照寫；其他的（括號、點、空白…）會被 Pug 當成後面的語法，
 * 例如 `#x(onclick=alert(1))` 的括號就是屬性、裡面是會執行的 JS。
 */
const isShorthandId = (str: string) => /^[\w-]+$/.test(str);

const isShorthandClass = (str: string) => /^-{0,2}[_a-zA-Z][\w-]*$/.test(str);

export const isPlainTagName = (str: string) => /^\w(?:[-:\w]*\w)?$/.test(str);

const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;
const BYTE_ORDER_MARK = 0xfeff;

/**
 * 屬性名稱一樣沒有可靠的引號寫法（各版 Pug 對引號裡的反斜線、括號處理不同），所以只輸出
 * 由這些字元組成、括號成對的名稱：英數、非 ASCII 的字（各種語言的名稱），加上 HTML 與常見框架會用到的符號
 * （`@click`、`:href`、`#default`、`*ngIf`、`[(ngModel)]`、`[style.width.%]`、`?disabled`、`on:click|once`）。
 * 引號、反引號、反斜線、`=`、`,`、`!`、`/`、空白在 Pug 的屬性列裡都有意義，帶這些字元的名稱不輸出。
 */
const ASCII_ATTR_NAME_CHAR = /^[A-Za-z0-9_\-:.@#$*%|?()[\]{}]$/;

const isAttrNameChar = (char: string) => {
  const code = char.charCodeAt(0);
  if (code < 0x80) return ASCII_ATTR_NAME_CHAR.test(char);
  // ASCII 以外只排除控制字元、不換行空白（0x80–0xA0）、行分隔字元與 BOM
  return (
    code > 0xa0 &&
    code !== LINE_SEPARATOR &&
    code !== PARAGRAPH_SEPARATOR &&
    code !== BYTE_ORDER_MARK
  );
};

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

const isSafeAttrName = (str: string) =>
  str !== "" && str.split("").every(isAttrNameChar) && hasBalancedBrackets(str);

export const formatAttrsForTag = (attrs: Attr[], options: CompileOptions) =>
  attrs.reduce<{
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
      return {
        ...acc,
        attrs: acc.attrs.concat({ key, value }),
      };
    },
    { className: "", id: "", attrs: [] }
  );

const BACKSLASH = String.fromCharCode(92);

/** 引號字串裡不能照寫的字元 → 跳脫後的寫法（引號本身另外處理：只跳脫用來包字串的那一種） */
const QUOTED_ESCAPES: Record<string, string> = {
  [BACKSLASH]: BACKSLASH + BACKSLASH,
  [String.fromCharCode(13)]: BACKSLASH + "r",
  [String.fromCharCode(LINE_SEPARATOR)]: BACKSLASH + "u2028",
  [String.fromCharCode(PARAGRAPH_SEPARATOR)]: BACKSLASH + "u2029",
};

/**
 * Pug 的屬性值是 JS 運算式，這裡把值寫成 JS 字串：反斜線、用來包字串的那種引號都要跳脫，
 * 不然 JS 會把反斜線加字母的寫法吃掉，結尾的反斜線還會把收尾的引號變成字串的一部分。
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

/** 有換行的值用模板字串保留換行；反斜線、反引號、`${`（模板字串的插值）前面補反斜線 */
const toTemplateString = (str: string) =>
  "`" +
  str
    .split(BACKSLASH)
    .join(BACKSLASH + BACKSLASH)
    .split("`")
    .join(BACKSLASH + "`")
    .split("${")
    .join(BACKSLASH + "${") +
  "`";

const wrapInQuotes = (
  str: string | undefined,
  options: Pick<CompileOptions, "doubleQuotes">
) => {
  if (str === undefined) return null;
  if (/\n/.test(str)) return toTemplateString(str);
  if (options.doubleQuotes && !str.includes(`"`))
    return toQuotedString(str, `"`);
  return toQuotedString(str, `'`);
};

export const compileAttrs = (attrs: Attr[], options: CompileOptions) =>
  attrs
    .filter(({ key }) => isSafeAttrName(key))
    .map(({ key, value }) =>
      [key, wrapInQuotes(value, options)]
        .filter((str) => str != null)
        .join(`${options.unescapedAttributes ? "!=" : "="}`)
    )
    .join(options.attrSep);
