import { decodeHTML } from "entities";
import { encode } from "html-entities";

import {
  compileAttrs,
  compileTagName,
  formatAttrsForTag,
  wrapAttrs,
} from "./compile-attrs";
import {
  Comment,
  CompileOptions,
  ConvertOptions,
  Doctype,
  IndentOptions,
  Node,
  Nodes,
  Script,
  Style,
  Tag,
  Text,
} from "./models";

const getFirstText = (nodes: Nodes[]) => {
  const [textNode] = nodes;
  if (textNode && textNode.node === Node.Text) return textNode;
  return null;
};

const getNodesWithoutText = (nodes: Nodes[]) => {
  const [textNode, ...other] = nodes;
  if (textNode && textNode.node === Node.Text) return other;
  return nodes;
};

const getIndent = ({ level, symbol }: IndentOptions) => symbol.repeat(level);

const wrapPreformattedText = (str: string, options: IndentOptions) =>
  str
    ? ".\n" +
      str
        .trim()
        .split("\n")
        .map((str) => getIndent(options) + str.trimStart())
        .join("\n")
    : "";

const compileDoctype = (_: Doctype, options: CompileOptions) =>
  `${getIndent(options)}doctype html`;

// 文字照舊用 html-entities 編碼 & < > " '，但 HTML 會當成字元參照開頭的 & 不再編碼：
// parser 給的是原始文字，&lt; 這類 entity 原本會被編成 &amp;lt;，render 後畫面上直接
// 看到「&lt;」（#55）。不先 decode 再 encode，是為了保留原本的寫法：那樣做 &nbsp; 會變成
// 看不見的 NBSP 字元寫進 Pug，&#169; 也會變成 ©。
//
// 切成每段都以 & 開頭（第一段除外），一段裡只有一個 &：decodeHTML 照 HTML 文字內容的
// 規則解碼（含沒分號的舊式 entity），有解碼出東西就表示開頭的 & 是字元參照。
//
// &# 後面接數字、&#x 後面接十六進位數字，照規範一定是字元參照，直接判定：entities 6 的
// decodeHTML 遇到位數很多的數字參照會溢位丟 RangeError（#62）
const NUMERIC_REF = /^&#(?:[0-9]|[xX][0-9a-fA-F])/;
const isCharRef = (chunk: string) =>
  NUMERIC_REF.test(chunk) || decodeHTML(chunk) !== chunk;

const encodeText = (text: string) =>
  text
    .split(/(?=&)/)
    .map((chunk) =>
      chunk.startsWith("&") && isCharRef(chunk)
        ? "&" + encode(chunk.slice(1))
        : encode(chunk)
    )
    .join("");

// 文字（以及 script / style 的內容、多行註解）裡的 #{…}、!{…}、#[…] 刻意不跳脫，
// 輸出的 Pug render 時仍是插值。README 的 Escaping 一節已寫明由呼叫端在轉換前處理；
// 改成預設跳脫會改變輸出，也會破壞刻意在 HTML 裡寫 Pug 插值當樣板的用法（#65）。
// 要改的話：預設跳脫並提供關閉的選項（發 major），或加選項、預設不跳脫
const compileText = (node: Text, options: CompileOptions) => {
  // 整個節點只有空白與換行（元素之間排版用的空行）時不輸出：下面會保留文字中間的空行，只有空白
  // 的節點有兩個以上的換行時就剩一行多出來的 | （#81）。只有空格或一個換行的節點原本就不輸出。
  // 只看 ASCII 空白；preserveWhitespace 時、pre / textarea 裡（空行是內容）照舊
  if (!options.preserveWhitespace && !options.preformatted && /^[ \t\n\f\r]*$/.test(node.value)) return "";
  const resultText = node.value
    .split("\n")
    // 砍掉文字最後換行完的空白(index +1 === arr.length)
    // example:
    //     text
    //   </h1>
    // 指的是</h1>前面的砍掉
    //
    // 砍掉第一個 '\r',空白值或空字串,避免前面多第一行(index === 0)
    // '\n    Hello World.\n    blah\n    blah\n\n\n\n    blah\n  '.split('\n')
    // ['', '    Hello World.', '    blah', '    blah', '', '', '', '    blah', '  ']
    // example:
    // <h1>
    //    text
    // 指的是<h1>這一行後面的值(不包含text那一行)
    .filter((str, index, arr) => (index +1 === arr.length || index === 0) ? !!str.trim() : true)
    .map((str) => `${getIndent(options)}| ${options.preserveWhitespace ? str : str.trim()}`)
    .join("\n");
  return options.encode ? encodeText(resultText) : resultText;
};

const compileSingleLineText = (node: Text, options: CompileOptions) =>
  options.encode ? encodeText(node.value) : node.value;

const compileComment = (node: Comment, options: CompileOptions) => {
  const start = getIndent(options) + "//";
  const clearedValue = node.value.trim();

  if (!clearedValue.includes("\n")) return start + " " + clearedValue;

  return (
    start +
    "\n" +
    clearedValue
      .split("\n")
      .map(
        (str) =>
          `${getIndent({ ...options, level: options.level + 1 })}${str.trim()}`
      )
      .join("\n")
  );
};

const compileScript = (node: Script, options: CompileOptions) =>
  `${getIndent(options)}script${wrapAttrs(
    compileAttrs(node.attrs, options)
  )}${wrapPreformattedText(node.value, {
    ...options,
    level: options.level + 1,
  })}`;

const compileStyle = (node: Style, options: CompileOptions) =>
  `${getIndent(options)}style${wrapAttrs(
    compileAttrs(node.attrs, options)
  )}${wrapPreformattedText(node.value, {
    ...options,
    level: options.level + 1,
  })}`;

const compileTag = (node: Tag, options: CompileOptions) => {
  const { attrs, className, id } = formatAttrsForTag(node.attrs, options);
  const name = compileTagName(node.name);

  let tag: string;
  if (options.classesAtEnd) {
    tag = [
      getIndent(options),
      name,
      id ? `#${id}` : "",
      wrapAttrs(compileAttrs(attrs, options)),
      className ? "." + className.split(" ").join(".") : "",
    ]
      .filter(Boolean)
      .join("");
  } else {
    tag = [
      getIndent(options),
      (id || className) && node.name === "div" ? "" : name,
      id ? `#${id}` : "",
      className ? "." + className.split(" ").join(".") : "",
      wrapAttrs(compileAttrs(attrs, options)),
    ]
      .filter(Boolean)
      .join("");
  }

  // 移除 </html標籤>換行(node: 2的那一行移除)
  // example:
  // node.children = [
  //   { node: 1, attrs: [], name: 'p', children: [Array] },
  //   { node: 2, value: '\r\n ' },
  // ]
  node.children = node.children.filter((child) => {
    if (child.node == Node.Text && isOnlyStartWithNewline(child.value)) {
      return false;
    }
    return true;
  });
    
  if (options.parser === "vue") {
    node.children = node.children.map((child) => {
      if (child.node == Node.Text && !options.preserveWhitespace) {
        child.value = child.value.split('\n').map(line => line.trim()).join('\n'); 
      }
      return child;
    });
  }
  const textNode = getFirstText(node.children);
  if (!textNode) return tag;
  if (textNode.value.includes("\n")) {
    // 只有空白的文字 compileText 回傳空字串（#81），不要多一個空行
    const text = compileText(textNode, { ...options, level: options.level + 1 });
    return text ? `${tag}\n${text}` : tag;
  }
  return `${tag} ${compileSingleLineText(textNode, options)}`;
};

/**
 * 檢查字串開頭有沒有 \r\n, \n ,只允許 \n後面空白其他字不行
 * @example '\r\n', '\n', '\n  ', '\r\n  ' => true
 * @example '\n abc', '\r\n abc', 'abc' => false 
 * */
const isOnlyStartWithNewline = (str: string) => /^\r?\n[ \t]*$/.test(str);

const CR = String.fromCharCode(13);

/**
 * Pug 讀檔時會先把 CR 換成換行，所以單獨一個 CR 在 Pug 裡就是新的一行：
 * 文字、註解、script / style 的內容裡若留著 CR，後面的字會變成一行新的 Pug 語法。
 * 這裡先換成一般的換行，後面切行、縮排的程式才看得到它。
 */
const normalizeNewlines = (ast: Nodes[]) => {
  for (const node of ast) {
    if ("value" in node)
      node.value = node.value.split(CR + "\n").join("\n").split(CR).join("\n");
    if (node.node === Node.Tag) normalizeNewlines(node.children);
  }
};

// 空白有意義的元素：裡面只有空白的文字（空行）是內容，照舊輸出（#81）
const PREFORMATTED_TAGS = ["pre", "textarea", "listing"];

export function compileAst(ast: Nodes[], options: ConvertOptions): string {
  normalizeNewlines(ast);
  // 移除 !DOCTYPE後面的 \n
  const findDocTypeElementIndex = ast.findIndex((el) => el.node === Node.Doctype);
  ast = ast.filter((el, index, arr) => {
    if (el?.node === Node.Text && isOnlyStartWithNewline(el.value)) {
      // 移除開頭的 \n：前面沒有節點可以看（原本讀 arr[-1].node 丟 TypeError，#75）。
      // 沒有 doctype 時 findDocTypeElementIndex + 1 也是 0，原本就會移除
      // 移除 !DOCTYPE後面的 \n
      if (index === 0 || index === findDocTypeElementIndex + 1) {
        return false;
      }

      // Node.Tag(html標籤), 移除html </tag> 的 \n
      // Node.Comment(註解), 移除註解下一行的 \n
      const prevEl = arr[index - 1];
      if (prevEl.node == Node.Tag || prevEl.node == Node.Comment) {
        return false;
      }
    }
    return true;
  });
  // 每一行 push 進同一個陣列，不在 reduce 裡 acc.concat：concat 每次複製整個陣列，同一層的
  // 節點很多時是平方時間（#76）；原本 concat(...deepCompile(children)) 還會把整棵子樹的每一行
  // 展開成函式參數，輸出太長時（約 12～16 萬行）超過參數上限丟 RangeError
  const deepCompile = (
    ast: Nodes[],
    level = 0,
    lines: string[] = [],
    preformatted = false,
  ) => {
    for (const node of ast) {
      const newOptions = { level, ...options, preformatted };
      switch (node.node) {
        case Node.Doctype:
          lines.push(compileDoctype(node, newOptions));
          break;
        case Node.Script:
          lines.push(compileScript(node, newOptions));
          break;
        case Node.Style:
          lines.push(compileStyle(node, newOptions));
          break;
        case Node.Text: {
          // 避免多出一行空值(a元素和strong元素中間多一行)
          // example:
          // <p>Hey there, <a href="#">html2jade</a> <strong>is awesome</strong></p>
          // p Hey there,
          //  a(href='#') html2jade
          //
          //  strong is awesome
          const text = compileText(node, newOptions);
          if (text) lines.push(text);
          break;
        }
        case Node.Comment:
          lines.push(compileComment(node, newOptions));
          break;
        case Node.Tag: {
          const inside =
            preformatted || PREFORMATTED_TAGS.includes(node.name.toLowerCase());
          lines.push(compileTag(node, { ...newOptions, preformatted: inside }));
          deepCompile(getNodesWithoutText(node.children), level + 1, lines, inside);
          break;
        }
      }
    }
    return lines;
  };

  return deepCompile(ast).join("\n") + "\n";
}
