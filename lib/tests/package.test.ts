import { execFileSync, execSync, spawnSync } from "child_process";
import fs from "fs";
import path from "path";

/**
 * 拿 build、pack 出來的套件，照使用端的方式載入（#40）。
 *
 * 其他測試直接 import 原始碼，package.json 指向不存在的檔案也照樣通過：
 * 5.3.2 起 `exports.import` 與 `module` 指向沒有產出的 dist/module.js，
 * `import` 這個套件就失敗，TypeScript 也找不到型別。
 *
 * 暫存專案放在 repo 的 node_modules 底下：套件的 dependencies 往上層找，
 * 會找到 repo 已經裝好的那份，不用再從 registry 安裝。代價是 devDependencies
 * 也找得到，dist 誤用了只在 devDependencies 的套件時，這裡抓不到。
 *
 * 這裡會重新 build，覆寫 dist/：發佈 workflow 在 test 之後 publish，發佈出去的
 * dist 就是這次 build 的產物。
 */
const root = path.resolve(__dirname, "../..");
const workDir = path.join(root, "node_modules", ".cache", "package-test");
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");

const html = '<p class="a">hi</p>';
const expected = "p.a hi";
const packedVersion = "0.0.0-packtest";

jest.setTimeout(30_000);

const node = (args: string[], input?: string) =>
  execFileSync(process.execPath, args, {
    cwd: workDir,
    encoding: "utf-8",
    input,
    // stderr 留在錯誤物件裡，不直接印到測試輸出
    stdio: "pipe",
  }).trim();

beforeAll(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  execSync("pnpm run build", { cwd: root, stdio: "pipe" });
  execSync(`pnpm pack --pack-destination "${workDir}"`, {
    cwd: root,
    stdio: "pipe",
  });

  const tarball = fs.readdirSync(workDir).find((f) => f.endsWith(".tgz"));
  if (!tarball) throw new Error("pnpm pack 沒有產出 .tgz");
  // 用相對路徑：GNU tar 會把 C:\... 的冒號當成遠端主機
  execFileSync("tar", ["-xzf", tarball], { cwd: workDir });

  const scope = path.join(workDir, "node_modules", "@finpo");
  fs.mkdirSync(scope, { recursive: true });
  fs.renameSync(path.join(workDir, "package"), path.join(scope, "xhtml2pug"));

  // 套件的版號改成跟 repo 不同的值：--version 要印出套件自己的版號。yargs 自動猜版號時
  // 讀的是 yargs 所在位置往上找到的 package.json：真實安裝是使用端專案，這裡 yargs 在
  // repo 的 node_modules，猜到的是 repo 的版號，跟套件相同的話測試會碰巧通過
  const pkgPath = path.join(scope, "xhtml2pug", "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
  fs.writeFileSync(
    pkgPath,
    JSON.stringify({ ...pkg, version: packedVersion }, null, 2),
  );
  fs.writeFileSync(
    path.join(workDir, "package.json"),
    JSON.stringify({ private: true }),
  );
}, 120_000);

test("ESM 可以 import", () => {
  const script = `import { convert } from "@finpo/xhtml2pug";
console.log(convert(${JSON.stringify(html)}, { bodyLess: true }));`;

  expect(node(["--input-type=module", "-e", script])).toBe(expected);
});

test("CommonJS 可以 require()", () => {
  const script = `const { convert } = require("@finpo/xhtml2pug");
console.log(convert(${JSON.stringify(html)}, { bodyLess: true }));`;

  expect(node(["-e", script])).toBe(expected);
});

// 瀏覽器裡沒有 Node 的 stream（Vite 換成空模組），hyntax 的進入點會一併載入
// 用 stream 的模組，套件一載入就壞（#70）
test("dist 不從 hyntax 的進入點匯入", () => {
  const dist = fs.readFileSync(
    path.join(
      workDir,
      "node_modules",
      "@finpo",
      "xhtml2pug",
      "dist",
      "main.js",
    ),
    "utf-8",
  );
  const hyntaxImports = [
    // from "…"、只為副作用的 import "…"、動態的 import("…")
    ...dist.matchAll(/\b(?:from|import)\s*\(?\s*["'](hyntax[^"']*)["']/g),
  ]
    .map((m) => m[1])
    .sort();

  expect(hyntaxImports).toEqual([
    "hyntax/lib/construct-tree.js",
    "hyntax/lib/tokenize.js",
  ]);
});

test("拿不到 Node 的 stream 時（瀏覽器的情況）也能載入並轉換", () => {
  // 預先載入：任何模組 require("stream") 都丟錯，模擬瀏覽器裡沒有 stream
  const blocker = path.join(workDir, "block-stream.cjs");
  fs.writeFileSync(
    blocker,
    `const Module = require("module");
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === "stream" || request === "node:stream") {
    throw new Error("stream is not available");
  }
  return load.call(this, request, ...rest);
};`,
  );
  const script = `import { convert } from "@finpo/xhtml2pug";
console.log(convert(${JSON.stringify(html)}, { bodyLess: true }));`;

  expect(
    node(["--require", blocker, "--input-type=module", "-e", script]),
  ).toBe(expected);
});

const bin = path.join(
  "node_modules",
  "@finpo",
  "xhtml2pug",
  "bin",
  "xhtml2pug.js",
);

// 直接拿結束碼與 stdout / stderr；input 給空字串等於 stdin 立刻結束（終端機裡沒有 pipe 時也一樣讀到空字串）
const cli = (args: string[], input: string) =>
  spawnSync(process.execPath, [bin, ...args], {
    cwd: workDir,
    encoding: "utf-8",
    input,
  });

test("CLI 從 stdin 讀 HTML", () => {
  expect(node([bin, "--bodyLess"], html)).toBe(expected);
});

test("CLI 沒有 stdin 時 --version 印出套件自己的版本號（#53）", () => {
  const result = cli(["--version"], "");

  expect({ status: result.status, stdout: result.stdout.trim() }).toEqual({
    status: 0,
    stdout: packedVersion,
  });
});

test("CLI 沒有 stdin 時 --help 印出說明", () => {
  const result = cli(["--help"], "");

  expect(result.status).toBe(0);
  expect(result.stdout).toContain("--bodyLess");
});

test("CLI 轉換失敗時結束碼為 1（#54）", () => {
  // vue parser 遇到沒有結束標籤的元素會丟錯
  const result = cli(["--parser", "vue"], "<div><p></div>");

  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("missing end tag");
});

test("CLI 轉換失敗時只印一行錯誤訊息與位置（#61）", () => {
  const result = cli(["--parser", "vue"], "<div><p></div>");

  expect(result.stderr.trim()).toBe(
    "xhtml2pug: Element is missing end tag. (line 1, column 6)",
  );
});

test.each([["0"], ["abc"], ["-1"], ["1.5"]])(
  "CLI --spaces=%s 不是正整數時報錯，不輸出結構錯誤的 Pug（#61）",
  (spaces) => {
    const result = cli([`--spaces=${spaces}`], html);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("--spaces must be a positive integer");
    // 不是 RangeError 之類的 stack trace
    expect(result.stderr).not.toMatch(/^\s+at /m);
  },
);

test("CLI --spaces=4 照常輸出", () => {
  const result = cli(["--bodyLess", "--spaces=4"], "<div><p>x</p></div>");

  expect({ status: result.status, stdout: result.stdout.trim() }).toEqual({
    status: 0,
    stdout: "div\n    p x",
  });
});

test("CLI 用 --tabs 時不檢查 --spaces（用不到）", () => {
  const result = cli(
    ["--bodyLess", "--tabs", "-s", "0"],
    "<div><p>x</p></div>",
  );

  expect({ status: result.status, stdout: result.stdout.trim() }).toEqual({
    status: 0,
    stdout: "div\n\tp x",
  });
});

test("CLI 重複給 -s 時，錯誤訊息帶上實際收到的值", () => {
  const result = cli(["-s", "2", "-s", "4"], html);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "--spaces must be a positive integer (got [2,4])",
  );
});

// .cts 走 require 那條解析路徑；CommonJS 的 TypeScript 專案要 nodenext 才能 require ESM
test.each([
  ["bundler", "esnext", "mts"],
  ["node16", "node16", "mts"],
  ["nodenext", "nodenext", "mts"],
  ["nodenext", "nodenext", "cts"],
])(
  "TypeScript moduleResolution %s、module %s、.%s 檔找得到型別",
  (moduleResolution, module, ext) => {
    // convert(1) 那行確認拿到的是真的型別：型別落成 any 時，沒用到的 expect-error 反而會報錯
    const source = `import { convert } from "@finpo/xhtml2pug";
const pug: string = convert("<p>hi</p>", { bodyLess: true });
// @ts-expect-error 第一個參數要是字串
convert(1);
export { pug };
`;
    const file = `${moduleResolution}.${ext}`;
    fs.writeFileSync(path.join(workDir, file), source);

    // 不開 skipLibCheck：dist/types.d.ts 本身有錯（例如留下找不到的名稱）也要抓到。
    // types 清空，不自動載入 repo node_modules/@types 裡跟這裡無關的型別
    const config = `${moduleResolution}-${ext}.tsconfig.json`;
    fs.writeFileSync(
      path.join(workDir, config),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          strict: true,
          types: [],
          module,
          moduleResolution,
        },
        files: [file],
      }),
    );

    const result = spawnSync(process.execPath, [tsc, "-p", config], {
      cwd: workDir,
      encoding: "utf-8",
    });

    // 結束碼與 stderr 都要看：tsc 沒跑起來時只寫 stderr，只看 stdout 會誤判通過
    expect({
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
    }).toEqual({ status: 0, output: "" });
  },
);
