// 不從 hyntax 的進入點匯入，理由見 convert-ast.ts（#70）
import type { Tokenizer } from "hyntax";
import tokenize from "hyntax/lib/tokenize.js";

type Token = Tokenizer.AnyToken;

// hyntax 判斷註解結尾有 bug：--> 前面的 - 個數不對時認不出來（<!--- x --->、
// <!------ x ------>），也不支援規範允許的 --!>、<!-->、<!--->。認不出的註解會一路延伸到
// 後面某個 --> 或文件結尾，中間的元素全被吞進註解；到結尾的話節點還少了 value，原本讀它就丟
// TypeError（#67）。
//
// 所以註解內容不交給 hyntax：用 hyntax 的分段 tokenize（StreamTokenizer 用的同一個介面，
// 傳入上一段的 state 接著解析）每次只解析到下一個 <!--。hyntax 在那裡進入註解時，照 HTML
// 規範找出瀏覽器認定的結尾，自己產生註解的 token，再從結尾之後用新的 state 接著解析
// （註解只出現在 data context，結尾之後回到 data context）。在 script、屬性值裡的 <!--
// hyntax 不會進入註解，照常接著解析。每個字只解析一次，大量註解也是線性時間。
// 全部 token 一起交給 constructTree，後面的結束標籤才會關到正確的元素。
//
// 瀏覽器的規則（規範的 comment 系列 tokenizer 狀態）：<!-->、<!---> 是空註解；其他註解在
// 第一個 --> 或 --!> 結束；到文件結尾都沒結束時，內容延伸到結尾，但最後的 -、--、--! 不算
const COMMENT_START = "<!--";
const TRAILING_COMMENT_END = /--!?$|-$/;

// hyntax 的 State.currentContext 型別是 string，用它自己的 context 型別宣告，打錯字時 typecheck 抓得到
const DATA_CONTEXT: Tokenizer.ContextTypes.Data = "tokenizer-context:data";
const COMMENT_CONTENT_CONTEXT: Tokenizer.ContextTypes.CommentContent =
  "tokenizer-context:comment-content";

const findCommentEnd = (html: string, contentStart: number) => {
  for (const abrupt of [">", "->"]) {
    if (html.startsWith(abrupt, contentStart)) {
      return { index: contentStart, text: abrupt };
    }
  }
  // 每次建立新的 regex：g 旗標的 regex 靠 lastIndex 決定起點，共用一個容易互相干擾
  const commentEnd = /--!?>/g;
  commentEnd.lastIndex = contentStart;
  const match = commentEnd.exec(html);
  return match ? { index: match.index, text: match[0] } : undefined;
};

const commentToken = (
  type: "token:comment-content" | "token:comment-end",
  content: string,
  startPosition: number,
): Token => ({
  type,
  content,
  startPosition,
  endPosition: startPosition + content.length - 1,
});

// 從 html 的 position 開始、在 data context 的 state（與 hyntax 自己的初始 state 相同）
const dataState = (position: number): Tokenizer.State => ({
  currentContext: DATA_CONTEXT,
  contextParams: {},
  decisionBuffer: "",
  accumulatedContent: "",
  caretPosition: position,
});

// hyntax 在標籤裡只把空白、\n、\t 當成分隔，不認得 CR（瀏覽器解析前會把 CR 換成 LF，在這些位置
// 就是空白），CRLF 換行的檔案（例如 Prettier 格式化後用 CRLF 存）會碰到（#74）：
// - 結束標籤：hyntax 用 /^<\/((?:.|\n)*)>$/ 取名稱，. 不含 CR、LS、PS，丟「Unable to parse close
//   tag name」。換成空白，照 hyntax trim 名稱的做法處理。LS、PS 瀏覽器會當成名稱的一部分（結束
//   標籤對不上而被忽略），但實際 HTML 幾乎不會出現，當成空白比較接近原意
// - 屬性名稱：行尾的 CR 被當成名稱的一部分（checked\r），屬性之間的 CR 自成一個名稱；compile-attrs
//   丟掉含控制字元的名稱，行尾的布林屬性就悄悄消失。去掉前後的 CR，只剩空字串的略過（後面接 =
//   的保留，否則值會接到前一個屬性上）
// - 未加引號的屬性值：行尾的 CR 被當成值的一部分（type=text\r），去掉
// 加引號的屬性值裡的 CR 刻意原樣保留（render 後一字不差，見 README 的 Escaping）
const normalizeTagTokens = (tokens: Token[]): Token[] => {
  const result: Token[] = [];
  tokens.forEach((token, i) => {
    const replace = (content: string) =>
      result.push(content === token.content ? token : { ...token, content });

    switch (token.type) {
      case "token:close-tag":
        replace(token.content.replace(/[\r\u2028\u2029]/g, " "));
        return;
      case "token:attribute-key": {
        const key = token.content.replace(/^\r+|\r+$/g, "");
        if (
          key === "" &&
          tokens[i + 1]?.type !== "token:attribute-assignment"
        ) {
          return;
        }
        replace(key === "" ? token.content : key);
        return;
      }
      case "token:attribute-value":
        if (tokens[i - 1]?.type === "token:attribute-assignment") {
          replace(token.content.replace(/\r+$/, ""));
          return;
        }
        result.push(token);
        return;
      default:
        result.push(token);
    }
  });
  return result;
};

export const tokenizeHtml = (html: string): Token[] =>
  normalizeTagTokens(tokenizeWithComments(html));

function tokenizeWithComments(html: string): Token[] {
  const tokens: Token[] = [];
  let state = dataState(0);
  let position = 0;

  for (;;) {
    const next = html.indexOf(COMMENT_START, position);
    if (next === -1) {
      return tokens.concat(tokenize(html.slice(position), state).tokens);
    }

    const contentStart = next + COMMENT_START.length;
    const chunk = tokenize(html.slice(position, contentStart), state, {
      isFinalChunk: false,
    });
    // 不用 push(...chunk.tokens)：一段的 token 很多時（<!-- 前面是很長的內容）會超過函式參數的
    // 上限丟 RangeError；也不每段 concat，註解多的時候會變平方時間
    for (const token of chunk.tokens) tokens.push(token);
    state = chunk.state;
    position = contentStart;
    if (state.currentContext !== COMMENT_CONTENT_CONTEXT) continue;

    // hyntax 剛在 next 產生 comment-start，接下來由這裡處理
    const end = findCommentEnd(html, contentStart);
    if (!end) {
      const content = html
        .slice(contentStart)
        .replace(TRAILING_COMMENT_END, "");
      tokens.push(commentToken("token:comment-content", content, contentStart));
      return tokens;
    }

    tokens.push(
      commentToken(
        "token:comment-content",
        html.slice(contentStart, end.index),
        contentStart,
      ),
      commentToken("token:comment-end", end.text, end.index),
    );
    position = end.index + end.text.length;
    state = dataState(position);
  }
}
