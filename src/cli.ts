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

import { createRequire } from "node:module";
import { parseArgs } from "node:util";

import { ConvertError } from "./errors.ts";
import { convert } from "./index.ts";
import type { Options, ParserName } from "./options.ts";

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
 * --spaces 的上限（SEC-011）：5.3.7 沒有上限，-s 1000000000 在 try 外面丟 RangeError，印出原始碼
 * 片段與 stack。實際的縮排不會超過幾個空白，32 已經很寬鬆
 */
export const MAX_SPACES = 32;

const NEGATED_META_FLAG = /^--no-(help|version)(=|$)/;

class UsageError extends Error {}

const usage = (message: string): never => {
  throw new UsageError(message);
};

/** 一行錯誤訊息：有位置時加上行與列；不印 stack 或路徑（RULE-019、Checkpoint 1 第 3 項） */
const errorLine = (error: unknown): string => {
  if (error instanceof ConvertError) {
    const { line, column } = error.loc.start;
    return `xhtml2pug: ${error.message} (line ${line}, column ${column})\n`;
  }
  const message = error instanceof Error ? error.message : String(error);
  return `xhtml2pug: ${message}\n`;
};

/** 自己的 package.json 的版號（src/cli.ts 與 dist/cli.js 都在套件根目錄的下一層） */
const ownVersion = (): string =>
  (createRequire(import.meta.url)("../package.json") as { version: string })
    .version;

/** 縮排單位：--tabs 優先，有它時不檢查 --spaces（RULE-009） */
const indentSymbol = (tabs: boolean, spaces: string): string => {
  if (tabs) return "\t";
  const count = Number(spaces);
  // 只收十進位數字：Number() 也接受 `0x4`、`1e1` 與前後的空白（#108）
  if (!/^\d+$/.test(spaces) || count <= 0) {
    usage(`--spaces must be a positive integer (got ${spaces})`);
  }
  if (count > MAX_SPACES) {
    usage(`--spaces must be at most ${MAX_SPACES} (got ${spaces})`);
  }
  return " ".repeat(count);
};

/**
 * 執行一次 CLI，回傳結束碼（0 或 1）。不直接碰 process，方便測試。
 */
export async function run(argv: readonly string[], io: CliIO): Promise<number> {
  let options: Options;
  try {
    const negated = argv.find((arg) => NEGATED_META_FLAG.test(arg));
    if (negated !== undefined) usage(`Unknown option '${negated}'`);
    const { values } = parseArgs({
      args: [...argv],
      options: CLI_OPTIONS,
      strict: true,
      allowNegative: true,
      allowPositionals: false,
    });
    // --help / --version 在讀 stdin 之前處理（#53）
    if (values.help) {
      io.stdout(HELP_TEXT);
      return 0;
    }
    if (values.version) {
      io.stdout(`${ownVersion()}\n`);
      return 0;
    }
    if (values.parser !== "html" && values.parser !== "vue") {
      usage(`--parser must be "html" or "vue" (got ${values.parser})`);
    }
    options = {
      bodyLess: values.bodyLess,
      attrComma: values.attrComma,
      encode: values.encode,
      doubleQuotes: values.doubleQuotes,
      inlineCSS: values.inlineCSS,
      classesAtEnd: values.classesAtEnd,
      parser: values.parser as ParserName,
      preserveWhitespace: values.preserveWhitespace,
      unescapedAttributes: values.unescapedAttributes,
      escapeInterpolation: values.escapeInterpolation,
      symbol: indentSymbol(values.tabs, values.spaces),
    };
  } catch (error) {
    // 旗標錯誤：說明加一行錯誤（parseArgs 的錯誤也在這裡，例如未知旗標、位置參數）
    io.stderr(`${HELP_TEXT}\n${errorLine(error)}`);
    return 1;
  }

  const input = await io.readStdin();
  if (input === "") {
    // 沒有輸入（包括 stdin 是終端機）：印說明、不轉換（RULE-013）
    io.stderr(HELP_TEXT);
    return 0;
  }
  try {
    // 與 5.3.7 的 console.log 相同：Pug 原始碼後面再加一個換行
    io.stdout(`${convert(input, options)}\n`);
    return 0;
  } catch (error) {
    io.stderr(errorLine(error));
    return 1;
  }
}

/** bin/xhtml2pug.js 的進入點：把 process 接到 run() */
export async function main(): Promise<void> {
  // 讀的一方先關閉（`xhtml2pug | head -1`）時寫入是 EPIPE：輸出已經沒人要，與 5.3.7 相同安靜結束。
  // 沒處理的話是 unhandled 'error'，印出 stack 與絕對路徑（#108）。其他寫入錯誤照一般錯誤印一行
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") return;
    process.stderr.write(errorLine(error));
    process.exitCode = 1;
  });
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
