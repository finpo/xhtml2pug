// 標籤名稱與屬性的輸出（RULE-001、007、008、011、012、029）。
//
// HTML 裡的字寫進 Pug 之後只能是資料：名稱與值一律寫成 Pug 不會當成語法的形式。
import type { Attribute } from "../ast.ts";
import type { AttrSeparator, EmitOptions } from "../options.ts";

/** 標籤所需的欄位；Element 與 RawText 都符合 */
export interface TagLike {
  readonly name: string;
  readonly attrs: readonly Attribute[];
}

const BACKSLASH = "\\";

/**
 * 看不見、或看起來跟一般空白一樣的字元（#72）。屬性值照 HTML 規範解碼後，&nbsp;、&#x200B; 這類
 * entity 都會變成這種字元：
 * - 屬性值裡寫成 \uXXXX，Pug 原始碼看得出來，render 結果不變
 * - 屬性名稱沒辦法跳脫，有這些字元的名稱不輸出（雙向文字的控制字元能讓原始碼看起來跟實際內容
 *   不同，Trojan Source）
 *
 * 不含 ZWJ / ZWNJ（U+200C、U+200D）：emoji 組合與波斯文、印度文字要用到；全形空白（U+3000）在
 * 中日文裡常見、看得出來。只處理 BMP 的字元（逐個 UTF-16 code unit 比對）。
 */
const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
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
  [0x205f, 0x206f], // 數學用空白、word joiner、看不見的運算子、雙向文字的隔離
  [0xfeff, 0xfeff], // BOM
  [0xfff9, 0xfffb], // interlinear annotation
];

const INVISIBLE = new Set<number>();
for (const [from, to] of INVISIBLE_RANGES) {
  for (let code = from; code <= to; code++) INVISIBLE.add(code);
}

/**
 * 字串裡要跳脫的字元（引號另外處理：只跳脫用來包字串的那一種）。反斜線與 CR 是正確性所必需：
 * 反斜線會和後面的字組成跳脫，原樣的 CR 會被 Pug 換成換行；Tab 與看不見的字元只是讓原始碼看得出來。
 */
const escapeOf = (code: number): string | undefined => {
  if (code === 0x5c) return BACKSLASH + BACKSLASH;
  if (code === 0x0d) return BACKSLASH + "r";
  if (code === 0x09) return BACKSLASH + "t";
  if (INVISIBLE.has(code)) {
    return BACKSLASH + "u" + code.toString(16).padStart(4, "0");
  }
  return undefined;
};

/** 不用跳脫的字元：可見的 ASCII（反斜線、引號、反引號除外）與 BMP 以外的情況由 escapeOf 判斷 */
const needsEscape = (code: number, quote: number): boolean =>
  code === quote || code === 0x5c || code < 0x20 || code >= 0x7f;

/** 寫成 JS 字串：反斜線、用來包字串的那種引號、CR、看不見的字元跳脫 */
const toQuotedString = (value: string, quote: '"' | "'"): string => {
  const q = quote.charCodeAt(0);
  let out = quote;
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (!needsEscape(code, q)) continue;
    const escaped = code === q ? BACKSLASH + quote : escapeOf(code);
    if (escaped === undefined) continue;
    out += value.slice(from, i) + escaped;
    from = i + 1;
  }
  return out + value.slice(from) + quote;
};

/** 有換行的值用模板字串保留換行；反斜線、反引號、`${` 前面補反斜線 */
const toTemplateString = (value: string): string => {
  const BACKTICK = 0x60;
  let out = "";
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (!needsEscape(code, BACKTICK)) continue;
    const escaped = code === BACKTICK ? BACKSLASH + "`" : escapeOf(code);
    if (escaped === undefined) continue;
    out += value.slice(from, i) + escaped;
    from = i + 1;
  }
  out += value.slice(from);
  return "`" + out.split("${").join(BACKSLASH + "${") + "`";
};

const UNESCAPED_SPECIAL = /["<>]/g;
const UNESCAPED_ENTITY: Readonly<Record<string, string>> = {
  '"': "&quot;",
  "<": "&lt;",
  ">": "&gt;",
};

/**
 * `!=` 的值 Pug 不跳脫、原樣放進 `"…"`：
 * - 雙引號會把屬性提早結束，寫成 `&quot;`（5.3.7 就有）
 * - `<`、`>` 寫成 `&lt;`、`&gt;`（F8，SEC-012）：原樣留在屬性值裡，輸出的 HTML 被其他工具重新
 *   序列化或放進不同的上下文時可能變成標籤（mXSS）。瀏覽器解碼後屬性值與原文相同
 * `&` 不動：unescapedAttributes 時屬性值不解碼，原文的 entity 照原樣留著
 */
const escapeUnescapedValue = (value: string): string =>
  value.replace(UNESCAPED_SPECIAL, (c) => UNESCAPED_ENTITY[c] as string);

/**
 * 屬性值寫成能還原原值的 JS 字串字面值（RULE-001）：引號選擇、跳脫、NBSP、含換行時用模板字串
 * （`${` 前面補反斜線）；unescapedAttributes 時用 `!=`，並把 `<`、`>` 寫成 `&lt;`、`&gt;`（F8，SEC-012）。
 * 屬性值不跳脫 Pug 插值（§7）。
 */
export function emitAttributeValue(
  value: string,
  options: EmitOptions,
): string {
  const v = options.unescapedAttributes ? escapeUnescapedValue(value) : value;
  if (v.includes("\n")) return toTemplateString(v);
  if (options.doubleQuotes && !v.includes('"')) return toQuotedString(v, '"');
  return toQuotedString(v, "'");
}

/** `#id`、`.class` 簡寫的位置沒有引號可以包，只有單純的識別字才照寫 */
const allowShorthandValue = (value: string): boolean => !/[{}_]/.test(value);
const isShorthandId = (value: string): boolean => /^[\w-]+$/.test(value);
const isShorthandClass = (value: string): boolean =>
  /^-{0,2}[_a-zA-Z][\w-]*$/.test(value);

const isPlainTagName = (name: string): boolean =>
  /^\w(?:[-:\w]*\w)?$/.test(name);

/**
 * Pug 會先把這些字開頭的一行當成自己的語法（`if`、`each`、`include`…），輪不到標籤：
 * `<if>x()</if>` 照寫成 `if x()` 就是一個會執行的條件式。`doctype` 連後面接別的字也算。
 */
const PUG_KEYWORD =
  /^(?:(?:if|unless|else|each|for|while|case|when|default|extends?|include|mixin|block|append|prepend|yield)(?!\w)|doctype)/;

/**
 * 標籤名稱（RULE-007）：與 Pug 關鍵字衝突、或不是單純識別字時改用插值寫法
 * （`<if>` → `#{"if"}`，絕不跳脫，§7）；`my-widget`、`iframe` 照寫。
 */
export function emitTagName(name: string): string {
  return cached(tagNameCache, name, () =>
    isPlainTagName(name) &&
    !PUG_KEYWORD.test(name) &&
    !Object.hasOwn(Object.prototype, name)
      ? name
      : `#{${toQuotedString(name, '"')}}`,
  );
}

/**
 * 標籤與屬性名稱大量重複（div、class、href…），寫法算過就記住。上限是為了不讓大量不同名稱的
 * 輸入佔住記憶體：超過就整個清掉重來
 */
const CACHE_LIMIT = 2048;
const tagNameCache = new Map<string, string>();
const attrNameCache = new Map<string, string | null>();
const cached = <T>(cache: Map<string, T>, key: string, compute: () => T): T => {
  const hit = cache.get(key);
  if (hit !== undefined || cache.has(key)) return hit as T;
  if (cache.size >= CACHE_LIMIT) cache.clear();
  const value = compute();
  cache.set(key, value);
  return value;
};

// 與 Object.prototype 屬性同名的標籤（constructor、__proto__、vue parser 的 toString…）也用插值寫法
// （SEC-010）：Pug 用一般物件查 void 元素，照寫的話會被當成自我關閉，有內容時丟錯；插值的名稱
// 在編譯時不查表。5.3.7 的 html parser 遇到這些標籤丟 TypeError，vue parser 照寫，Pug 一樣 render 不了

/** 可以不加引號直接寫的 ASCII 字元：英數與 HTML、常見框架會用到的符號 */
const PLAIN_NAME_CHAR = /^[A-Za-z0-9_\-:.@#$*%|?()[\]{}]$/;
/** 最常見的名稱（小寫、數字、-）直接判定可以照寫 */
const SIMPLE_NAME = /^[a-z][a-z0-9-]*$/;

/** 控制字元與看不見的字元：不管有沒有引號都不該出現在名稱裡 */
const isUnprintable = (code: number): boolean =>
  code < 0x20 || INVISIBLE.has(code);

const isNameChar = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return code < 0x80 ? PLAIN_NAME_CHAR.test(char) : !isUnprintable(code);
};

/**
 * 屬性之間不用逗號分隔時，Pug 會把「值後面的空白加運算符號」當成同一個運算式繼續讀：
 * `a="x" [f()]="y"` 的 `[f()]` 會被執行。只有這些字元開頭的名稱不會被接上去。
 */
const isSafeNameStart = (char: string): boolean =>
  char.charCodeAt(0) < 0x80 ? /^[A-Za-z0-9_:@#$]$/.test(char) : true;

/** 引號也包不住的字元：屬性名稱原樣放進 JS 字串或 HTML 時會改變結構 */
const UNQUOTABLE = new Set([BACKSLASH, '"', " ", "=", ">", "/"]);

const BRACKET_PAIRS: Readonly<Record<string, string>> = {
  ")": "(",
  "]": "[",
  "}": "{",
};

const hasBalancedBrackets = (name: string): boolean => {
  const stack: string[] = [];
  for (const char of name.split("")) {
    if (char === "(" || char === "[" || char === "{") stack.push(char);
    else if (
      Object.hasOwn(BRACKET_PAIRS, char) &&
      stack.pop() !== BRACKET_PAIRS[char]
    ) {
      return false;
    }
  }
  return stack.length === 0;
};

/**
 * 屬性名稱（RULE-008）：照寫、加引號或丟棄（回傳 null）。
 * 用空白分隔（attrComma=false）時，`*ngIf`、`[(ngModel)]` 這類名稱要加引號。
 */
export function emitAttributeName(
  name: string,
  attrSep: AttrSeparator,
): string | null {
  if (name === "") return null;
  if (SIMPLE_NAME.test(name)) return name;
  return cached(attrNameCache, attrSep + name, () =>
    attributeNameOf(name, attrSep),
  );
}

const attributeNameOf = (
  name: string,
  attrSep: AttrSeparator,
): string | null => {
  const chars = name.split("");
  if (
    chars.every(isNameChar) &&
    hasBalancedBrackets(name) &&
    (attrSep.includes(",") || isSafeNameStart(chars[0] as string))
  ) {
    return name;
  }
  if (
    chars.some(
      (char) => UNQUOTABLE.has(char) || isUnprintable(char.charCodeAt(0)),
    )
  ) {
    return null;
  }
  return name.includes("'") ? `"${name}"` : `'${name}'`;
};

/** HTML 只把英文字母當成不分大小寫，所以不用 toLowerCase()（它連其他文字的大寫也會轉） */
const asciiLower = (name: string): string =>
  /[A-Z]/.test(name) ? name.replace(/[A-Z]/g, (c) => c.toLowerCase()) : name;

/** 同名的屬性只留第一個（RULE-011）；Pug 遇到重複的名稱會編譯失敗 */
const dedupe = (
  attrs: readonly Attribute[],
  caseInsensitive: boolean,
): readonly Attribute[] => {
  if (attrs.length < 2) return attrs;
  const keys = attrs.map((attr) =>
    caseInsensitive ? asciiLower(attr.name) : attr.name,
  );
  // 屬性通常只有幾個：逐一比對比建 Set 快
  const seenBefore =
    keys.length <= 8
      ? (i: number) => keys.indexOf(keys[i] as string) < i
      : (() => {
          const first = new Map<string, number>();
          keys.forEach((key, i) => {
            if (!first.has(key)) first.set(key, i);
          });
          return (i: number) => (first.get(keys[i] as string) as number) < i;
        })();
  let out: Attribute[] | undefined;
  for (let i = 0; i < attrs.length; i++) {
    if (seenBefore(i)) {
      out ??= attrs.slice(0, i);
    } else {
      out?.push(attrs[i] as Attribute);
    }
  }
  return out ?? attrs;
};

/** 沒有值的 class / style 寫成空字串（RULE-029，#95）：不然 Pug render 成 class="true" */
const VALUE_REQUIRED = new Set(["class", "style"]);

/** 屬性清單，包在括號裡；沒有可以輸出的屬性時是空字串 */
const emitAttributeList = (
  attrs: readonly Attribute[],
  options: EmitOptions,
): string => {
  const operator = options.unescapedAttributes ? "!=" : "=";
  let out = "";
  for (const attr of attrs) {
    const name = emitAttributeName(attr.name, options.attrSep);
    if (name === null) continue;
    const value =
      attr.value === undefined && VALUE_REQUIRED.has(attr.name)
        ? ""
        : attr.value;
    const item =
      value === undefined
        ? name
        : name + operator + emitAttributeValue(value, options);
    out = out === "" ? item : out + options.attrSep + item;
  }
  return out === "" ? "" : `(${out})`;
};

/** script / style 的標籤行開頭：名稱與屬性清單，沒有 id / class 簡寫（5.3.7 的 compileScript） */
export function emitRawTagHead(
  tag: TagLike,
  options: EmitOptions,
  attrNamesCaseInsensitive: boolean,
): string {
  return (
    tag.name +
    emitAttributeList(dedupe(tag.attrs, attrNamesCaseInsensitive), options)
  );
}

/**
 * 標籤行開頭：名稱、id / class 簡寫與屬性清單（`#main.btn.btn-primary(title="x")`）。
 * - 重複的屬性只留第一個；attrNamesCaseInsensitive 時不分大小寫比對（RULE-011）。
 * - id / class 簡寫的條件與位置、classesAtEnd、inlineCSS（RULE-012）。
 * - 沒有值的 class / style 寫成空字串（RULE-029）。
 */
export function emitTagHead(
  tag: TagLike,
  options: EmitOptions,
  attrNamesCaseInsensitive: boolean,
): string {
  let id = "";
  let className = "";
  const rest: Attribute[] = [];
  for (const attr of dedupe(tag.attrs, attrNamesCaseInsensitive)) {
    const value = attr.value;
    if (
      attr.name === "id" &&
      value &&
      allowShorthandValue(value) &&
      isShorthandId(value)
    ) {
      id = value;
    } else if (
      attr.name === "class" &&
      value &&
      allowShorthandValue(value) &&
      !options.inlineCSS &&
      value.split(" ").every(isShorthandClass)
    ) {
      className = value;
    } else {
      rest.push(attr);
    }
  }

  const name = emitTagName(tag.name);
  const idPart = id ? `#${id}` : "";
  const classPart = className ? "." + className.split(" ").join(".") : "";
  const attrPart = emitAttributeList(rest, options);
  if (options.classesAtEnd) return name + idPart + attrPart + classPart;
  // 有 id 或 class 簡寫時省略 div
  const head = (id || className) && tag.name === "div" ? "" : name;
  return head + idPart + classPart + attrPart;
}
