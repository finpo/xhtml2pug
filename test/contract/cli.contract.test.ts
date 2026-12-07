// 驗收測試：src/cli.ts（RULE-009、013、019、020；Checkpoint 1 第 1、3 項）。
// 慣例見 options.contract.test.ts 開頭。6.0 的 CLI 在同一個 process 裡呼叫 run()；5.3.7 的 CLI 啟動
// npm alias 的 bin。
import { readFileSync } from "node:fs";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

import { describe, expect, it } from "vitest";

import { CLI_OPTIONS, HELP_TEXT } from "../../src/cli.ts";
import { convert } from "../../src/index.ts";
import { BOOLEAN_OPTION_KEYS } from "../../src/options.ts";
import { runCli, runReferenceCli } from "../helpers/cli.ts";
import { fromRoot } from "../helpers/paths.ts";
import { reference } from "../helpers/reference.ts";

const parseCli = (args: string[]) =>
  parseArgs({ args, options: CLI_OPTIONS, strict: true, allowNegative: true });

describe("CLI 旗標設定（AI_NATIVE_SPEC.md §3 CliFlags）", () => {
  it("RULE-020 [6.0] CLI_OPTIONS 是合法的 parseArgs 設定，預設值照規格（attrComma、doubleQuotes 是 false）", () => {
    const config: ParseArgsOptionsConfig = CLI_OPTIONS;
    expect(Object.keys(config)).toContain("spaces");
    expect(parseCli([]).values).toEqual({
      bodyLess: false,
      tabs: false,
      spaces: "2",
      attrComma: false,
      encode: true,
      doubleQuotes: false,
      inlineCSS: false,
      classesAtEnd: false,
      parser: "html",
      preserveWhitespace: false,
      unescapedAttributes: false,
      escapeInterpolation: false,
    });
  });

  it("CP1-1 [6.0] 短旗標照規格；--no-encode 可用", () => {
    const shorts = Object.fromEntries(
      Object.entries(CLI_OPTIONS).map(([name, option]) => [
        name,
        "short" in option ? option.short : undefined,
      ]),
    );
    expect(shorts).toEqual({
      bodyLess: "b",
      tabs: "t",
      spaces: "s",
      attrComma: "a",
      encode: "e",
      doubleQuotes: "q",
      inlineCSS: "i",
      classesAtEnd: "c",
      parser: "p",
      preserveWhitespace: "w",
      unescapedAttributes: "u",
      escapeInterpolation: undefined,
      help: undefined,
      version: undefined,
    });
    expect(parseCli(["--no-encode"]).values.encode).toBe(false);
  });

  it("[6.0] 每個布林選項都有 CLI 旗標（REIMAGINED_ARCHITECTURE.md §2）", () => {
    for (const key of BOOLEAN_OPTION_KEYS) {
      expect(CLI_OPTIONS).toHaveProperty([key, "type"], "boolean");
    }
  });

  it("CP1-1 [6.0] 說明文字固定英文，列出每個旗標與 --no-encode", () => {
    expect(HELP_TEXT).toMatch(/^Usage: xhtml2pug /);
    for (const name of Object.keys(CLI_OPTIONS)) {
      expect(HELP_TEXT).toContain(`--${name}`);
    }
    expect(HELP_TEXT).toContain("--no-encode");
    // 說明文字只用 ASCII，不隨語系變
    expect(HELP_TEXT).toMatch(/^[\x20-\x7e\n]*$/);
  });
});

describe("RULE-009: CLI 縮排單位與 --spaces 必須是正整數", () => {
  const html = "<div><p>x</p></div>";

  it("RULE-009 [5.3.7] --spaces=4 每層 4 個空白；--spaces=0 時 exit 1", () => {
    expect(runReferenceCli(["--bodyLess", "--spaces=4"], html)).toMatchObject({
      code: 0,
      stdout: "div\n    p x\n\n",
    });
    const invalid = runReferenceCli(["--spaces=0"], html);
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).toBe("");
    expect(invalid.stderr).toContain(
      "--spaces must be a positive integer (got 0)",
    );
  });

  it.fails("RULE-009 [6.0] --spaces=4 每層 4 個空白", async () => {
    expect(await runCli(["--bodyLess", "--spaces=4"], html)).toEqual({
      code: 0,
      stdout: "div\n    p x\n\n",
      stderr: "",
    });
  });

  it.fails.each(["0", "-1", "1.5", "abc", ""])(
    "RULE-009 [6.0] --spaces=%j 時 exit 1，stdout 沒有輸出",
    async (spaces) => {
      const result = await runCli([`--spaces=${spaces}`], html);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("--spaces must be a positive integer");
    },
  );

  it.fails("RULE-009 [6.0] --spaces=0 的訊息與 5.3.7 相同", async () => {
    const result = await runCli(["--spaces=0"], html);
    expect(result.stderr).toContain(
      "--spaces must be a positive integer (got 0)",
    );
  });

  it.fails("RULE-009 [6.0] 用 --tabs 時不檢查 --spaces", async () => {
    expect(await runCli(["-b", "--tabs", "--spaces=0"], html)).toEqual({
      code: 0,
      stdout: "div\n\tp x\n\n",
      stderr: "",
    });
  });

  it.fails(
    "RULE-009 SEC-011 [6.0] --spaces 太大時是一般的錯誤、exit 1（上限值在 Phase 3 決定）",
    async () => {
      const result = await runCli(["--spaces=1000000000"], html);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr.trim().split("\n").at(-1)).toMatch(/^xhtml2pug: /);
    },
  );
});

describe("RULE-013: CLI 沒有輸入時顯示說明", () => {
  it("RULE-013 [5.3.7] stdin 是空字串：說明印到 stderr、exit 0、stdout 沒有輸出", () => {
    const result = runReferenceCli([], "");
    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("--bodyLess");
  });

  it.fails(
    "RULE-013 [6.0] stdin 是空字串：說明印到 stderr、exit 0、不轉換",
    async () => {
      expect(await runCli([], "")).toEqual({
        code: 0,
        stdout: "",
        stderr: HELP_TEXT,
      });
    },
  );
});

describe("RULE-019: CLI 轉換失敗的回報方式與結束碼", () => {
  const html = "<div><p></div>";
  const expected = {
    code: 1,
    stdout: "",
    stderr: "xhtml2pug: Element is missing end tag. (line 1, column 6)\n",
  };

  it("RULE-019 [5.3.7] 一行訊息加位置、exit 1、stdout 沒有輸出", () => {
    expect(runReferenceCli(["--parser", "vue"], html)).toEqual(expected);
  });

  it.fails("RULE-019 CP1-3 [6.0] 同上；不印 stack", async () => {
    const result = await runCli(["--parser", "vue"], html);
    expect(result).toEqual(expected);
    expect(result.stderr).not.toMatch(/\n\s+at /);
  });
});

describe("RULE-020: CLI 預設的引號與分隔符和函式庫相反", () => {
  const html = '<a href="x" title="y">go</a>';

  it("RULE-020 [5.3.7] CLI 是單引號、空白分隔；函式庫是雙引號、逗號分隔", () => {
    expect(runReferenceCli(["-b"], html)).toMatchObject({
      code: 0,
      stdout: "a(href='x' title='y') go\n\n",
    });
    expect(reference(html, { bodyLess: true })).toBe(
      'a(href="x", title="y") go\n',
    );
  });

  it.fails("RULE-020 [6.0] 同上", async () => {
    expect(await runCli(["-b"], html)).toEqual({
      code: 0,
      stdout: "a(href='x' title='y') go\n\n",
      stderr: "",
    });
    expect(convert(html, { bodyLess: true })).toBe(
      'a(href="x", title="y") go\n',
    );
  });
});

describe("Checkpoint 1：CLI 嚴格解析、說明與版號", () => {
  const html = "<p>a & b</p>";
  const strictCases = [
    ["未知旗標", ["--bogus"]],
    ["拼錯的旗標", ["--bodyles"]],
    ["位置參數", ["extra"]],
    ["kebab-case 別名", ["--body-less"]],
    ["--no-help", ["--no-help"]],
    ["--no-version", ["--no-version"]],
    ["parser 不是 html / vue", ["--parser", "xml"]],
  ] as const;

  it("CP1-1 [5.3.7] 舊行為：未知旗標、位置參數、kebab-case 別名都照常轉換", () => {
    for (const args of [["--bogus", "-b"], ["-b", "extra"], ["--body-less"]]) {
      expect(runReferenceCli(args, "<p>a</p>").code).toBe(0);
    }
  });

  it.fails.each(strictCases)(
    "CP1-1 [6.0] %s：exit 1，印說明與錯誤，stdout 沒有輸出",
    async (_name, args) => {
      const result = await runCli(args, html);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain(HELP_TEXT);
      expect(result.stderr).toMatch(/^xhtml2pug: .+$/m);
    },
  );

  it.fails("CP1-1 [6.0] --no-encode 保留", async () => {
    expect(await runCli(["-b", "--no-encode"], html)).toEqual({
      code: 0,
      stdout: "p a & b\n\n",
      stderr: "",
    });
  });

  it.fails("CP1-1 [6.0] --help 印說明到 stdout、exit 0", async () => {
    expect(await runCli(["--help"], html)).toEqual({
      code: 0,
      stdout: HELP_TEXT,
      stderr: "",
    });
  });

  it.fails(
    "CP1-1 [6.0] --version 印自己 package.json 的版號、exit 0",
    async () => {
      const { version } = JSON.parse(
        readFileSync(fromRoot("package.json"), "utf8"),
      ) as { version: string };
      expect(await runCli(["--version"], html)).toEqual({
        code: 0,
        stdout: `${version}\n`,
        stderr: "",
      });
    },
  );
});
