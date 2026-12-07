#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { hideBin } from "yargs/helpers";
import yargs from "yargs";
import { convert } from "../dist/main.js";

// 版號明確讀自己的 package.json：yargs 自動猜版號時，找的是安裝 xhtml2pug 的那個
// 專案的 package.json，--version 會印出使用端專案的版號
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf-8"),
);

async function init() {
  const argv = yargs(hideBin(process.argv))
    .scriptName("xhtml2pug")
    .version(version)
    .usage("$0 [args] < [file]", "converts HTML to Pug")
    .option("bodyLess", {
      alias: "b",
      default: false,
      desc: "Don't wrap into html > body",
      type: "boolean",
    })
    .option("tabs", {
      alias: "t",
      default: false,
      desc: "Use tabs as indent",
      type: "boolean",
    })
    .option("spaces", {
      alias: "s",
      default: 2,
      desc: "Number of spaces for indent",
      type: "number",
    })
    .option("attrComma", {
      alias: "a",
      default: false,
      desc: "Commas in attributes",
      type: "boolean",
    })
    .option("encode", {
      alias: "e",
      default: true,
      desc: "Encode html characters",
      type: "boolean",
    })
    .option("doubleQuotes", {
      alias: "q",
      default: false,
      desc: "Use double quotes for attributes",
      type: "boolean",
    })
    .option("inlineCSS", {
      alias: "i",
      default: false,
      desc: "Place all classes in class attribute",
      type: "boolean",
    })
    .option("classesAtEnd", {
      alias: "c",
      default: false,
      desc: "Place all classes after attributes",
      type: "boolean",
    })
    .option("parser", {
      alias: "p",
      default: "html",
      choices: ["html", "vue"],
      type: "string",
      desc: "html for any standard html, vue for any vue-like html",
    })
    .option("preserveWhitespace", {
      alias: "w",
      default: false,
      desc: "Preserve whitespaces and indentation in text nodes",
      type: "boolean"
    })
    .option("unescapedAttributes", {
      alias: "u",
      default: false,
      desc: "Output attributes in unescaped (!=) format",
      type: "boolean"
    })
    // 0、負數、小數、非數字（yargs 轉成 NaN）會讓縮排變空字串（輸出的結構錯掉）
    // 或讓 " ".repeat() 丟出 RangeError（#61）。用 --tabs 時用不到 spaces，不檢查。
    // 訊息帶上收到的值：重複給 -s 時 yargs 會變成陣列，只說「要正整數」會讓人困惑
    .check(({ spaces, tabs }) =>
      tabs || (Number.isInteger(spaces) && spaces > 0)
        ? true
        : `--spaces must be a positive integer (got ${
            Array.isArray(spaces) ? JSON.stringify(spaces) : String(spaces)
          })`,
    )
    .command("$0")
    .example("$0 -s 4 < index.html", "write to stdout")
    .example("$0 -s 4 < index.html > index.pug", "write to file")
    .example("$0 -p vue < component.html", "write to stdout and parse as vue");

  // 先解析參數再讀 stdin：--help、--version 由 yargs 處理並結束。原本先讀 stdin，
  // 讀到空字串（終端機裡沒有 pipe 時就是空的）就印說明結束，--version 永遠輪不到（#53）
  const args = await argv.parseAsync();

  const { default: getStdin } = await import("get-stdin");
  const html = await getStdin();
  if (!html) {
    argv.showHelp();
    return;
  }
  const {
    attrComma,
    bodyLess,
    classesAtEnd,
    doubleQuotes,
    encode,
    inlineCSS,
    parser,
    spaces,
    tabs,
    preserveWhitespace,
    unescapedAttributes,
  } = args;
  const options = {
    attrComma,
    bodyLess,
    encode,
    doubleQuotes,
    inlineCSS,
    symbol: tabs ? "\t" : " ".repeat(spaces),
    parser,
    classesAtEnd,
    preserveWhitespace,
    unescapedAttributes,
  };

  try {
    const result = convert(html, options);
    console.log(result);
  } catch (err) {
    // parser 對輸入丟出的錯誤（有 loc）只印一行訊息與位置：整個錯誤物件有 loc、stack
    // 等 1.6 KB，使用者要的只是哪裡錯（#61）。其他錯誤可能是 bug，照舊印出 stack
    const start = err?.loc?.start;
    console.error(
      start
        ? `xhtml2pug: ${err.message} (line ${start.line}, column ${start.column})`
        : err,
    );
    // 只印錯誤的話結束碼是 0，腳本與 CI 會當成成功（> out.pug 一樣會留下空檔，但呼叫端偵測得到失敗）（#54）
    process.exitCode = 1;
  }
}

init();
