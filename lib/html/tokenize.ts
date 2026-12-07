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

export function tokenizeHtml(html: string): Token[] {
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
