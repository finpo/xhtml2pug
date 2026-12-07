// CLI（AI_NATIVE_SPEC.md §3 /cli/xhtml2pug；RULE-009、013、019、020；Checkpoint 1 第 1、3 項）。
//
// - node:util 的 parseArgs（strict: true、allowNegative: true）。未知旗標、拼錯的旗標、位置參數一律
//   exit 1，並印說明與錯誤（Checkpoint 1 第 1 項）。kebab-case 別名拿掉；`--no-encode` 保留；
//   `--no-help`、`--no-version` 自己擋掉。
// - 說明文字固定英文、不隨語系變。
// - stdin 整個讀完才轉換；讀到空字串時印說明到 stderr、exit 0，不呼叫 convert()（RULE-013）。
// - 輸出是 PugSource 再加一個換行（與 5.3.7 的 console.log 相同，結尾兩個換行）。
// - 錯誤一律只印一行 `xhtml2pug: <message>`，有位置時加 ` (line L, column C)`，exit 1；
//   不印 stack 或絕對路徑（RULE-019、Checkpoint 1 第 3 項、SEC-011）。
// - --spaces 必須是正整數（RULE-009），並設上限（SEC-011；上限值在 Phase 3 決定）。
// - 預設 attrComma、doubleQuotes 都是 false，與函式庫相反（RULE-020）。
// 只有這個檔案可以匯入 `node:` 模組。

import { notImplemented } from "./errors.ts";

/** CLI 的輸入輸出；測試時注入假的實作 */
export interface CliIO {
  /** 讀完整個 stdin（utf-8）。終端機沒有 pipe 時回傳空字串 */
  readonly readStdin: () => Promise<string>;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

/**
 * parseArgs 的旗標設定（AI_NATIVE_SPEC.md §3 CliFlags）。spaces 用字串接收，自己驗證是正整數。
 * 用 `as const` 保留每個旗標的型別（isolatedDeclarations 不接受 `satisfies` 推論）；
 * 是否為合法的 ParseArgsOptionsConfig 由 test/contract/cli.contract.test.ts 檢查。
 */
export const CLI_OPTIONS = {
  bodyLess: { type: "boolean", short: "b", default: false },
  tabs: { type: "boolean", short: "t", default: false },
  spaces: { type: "string", short: "s", default: "2" },
  attrComma: { type: "boolean", short: "a", default: false },
  encode: { type: "boolean", short: "e", default: true },
  doubleQuotes: { type: "boolean", short: "q", default: false },
  inlineCSS: { type: "boolean", short: "i", default: false },
  classesAtEnd: { type: "boolean", short: "c", default: false },
  parser: { type: "string", short: "p", default: "html" },
  preserveWhitespace: { type: "boolean", short: "w", default: false },
  unescapedAttributes: { type: "boolean", short: "u", default: false },
  escapeInterpolation: { type: "boolean", default: false },
  help: { type: "boolean" },
  version: { type: "boolean" },
} as const;

/** 說明文字：固定英文（Checkpoint 1 第 1 項） */
export const HELP_TEXT: string = `Usage: xhtml2pug [options] < input.html > output.pug

Converts HTML to Pug.

Options:
  -b, --bodyLess             Don't wrap into html > body        [default: false]
  -t, --tabs                 Use tabs as indent                 [default: false]
  -s, --spaces <n>           Number of spaces for indent            [default: 2]
  -a, --attrComma            Commas in attributes               [default: false]
  -e, --encode               Encode html characters; --no-encode to disable
                                                                 [default: true]
  -q, --doubleQuotes         Use double quotes for attributes   [default: false]
  -i, --inlineCSS            Place all classes in class attribute
                                                                [default: false]
  -c, --classesAtEnd         Place all classes after attributes [default: false]
  -p, --parser <html|vue>    html for any standard html, vue for any vue-like
                             html                                [default: html]
  -w, --preserveWhitespace   Preserve whitespaces and indentation in text nodes
                                                                [default: false]
  -u, --unescapedAttributes  Output attributes in unescaped (!=) format
                                                                [default: false]
      --escapeInterpolation  Escape Pug interpolation (#{, !{, #[) in text,
                             blocks and comments                [default: false]
      --help                 Show help
      --version              Show version number

Examples:
  xhtml2pug -s 4 < index.html              write to stdout
  xhtml2pug -s 4 < index.html > index.pug  write to file
  xhtml2pug -p vue < component.html        write to stdout and parse as vue
`;

/**
 * 執行一次 CLI，回傳結束碼（0 或 1）。不直接碰 process，方便測試。
 */
export async function run(argv: readonly string[], io: CliIO): Promise<number> {
  return notImplemented(
    `cli.run(${argv.length} args, stdin=${typeof io.readStdin})`,
  );
}

/** bin/xhtml2pug.js 的進入點：把 process 接到 run() */
export async function main(): Promise<void> {
  process.exitCode = await run(process.argv.slice(2), {
    readStdin: readProcessStdin,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  });
}

async function readProcessStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
