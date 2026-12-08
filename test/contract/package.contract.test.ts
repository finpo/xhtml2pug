// 驗收測試：package.json、CI 與發佈流程（RULE-014、018、038、039、040）。
// 慣例見 options.contract.test.ts 開頭。這裡大多是設定檔的檢查，會實際執行 workflow 的 shell、
// tsc、npm pack 與 build 出來的套件。
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

import { convert as convertSource } from "../../src/index.ts";
import { runNode } from "../helpers/cli.ts";
import { fromRoot, ROOT } from "../helpers/paths.ts";

interface WorkflowStep {
  readonly name?: string;
  readonly id?: string;
  readonly run?: string;
  readonly uses?: string;
  readonly env?: Readonly<Record<string, string>>;
}

interface Workflow {
  readonly jobs: Readonly<
    Record<
      string,
      {
        readonly steps: readonly WorkflowStep[];
        readonly strategy?: { readonly matrix?: { readonly node?: number[] } };
        readonly needs?: string | readonly string[];
        readonly if?: string;
        readonly permissions?: Readonly<Record<string, string>>;
      }
    >
  >;
}

interface PackageJson {
  readonly name: string;
  readonly version: string;
  readonly type: string;
  readonly exports: unknown;
  readonly main?: string;
  readonly types?: string;
  readonly bin: unknown;
  readonly files: readonly string[];
  readonly engines: { readonly node: string };
  readonly packageManager: string;
  readonly scripts: Readonly<Record<string, string>>;
  readonly dependencies: Readonly<Record<string, string>>;
}

const readText = (file: string) => readFileSync(fromRoot(file), "utf8");
const pkg = JSON.parse(readText("package.json")) as PackageJson;
const ci = parseYaml(readText(".github/workflows/ci.yml")) as Workflow;
const release = parseYaml(
  readText(".github/workflows/release-please.yml"),
) as Workflow;

const TSC = fromRoot("node_modules", "typescript", "bin", "tsc");

function runTsc(project: string) {
  return spawnSync(process.execPath, [TSC, "-p", fromRoot(project)], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

const hasSh = spawnSync("sh", ["-c", "exit 0"]).status === 0;

const parseVersion = (v: string) => v.replace(/^v/, "").split(".").map(Number);

/** 版號比較：a >= b（只比 major.minor.patch） */
function versionAtLeast(version: string, minimum: string): boolean {
  const [a, b] = [parseVersion(version), parseVersion(minimum)];
  for (let i = 0; i < 3; i++) {
    const [x, y] = [a[i] ?? 0, b[i] ?? 0];
    if (x !== y) return x > y;
  }
  return true;
}

// 發佈分成兩個 job（SEC-013）：build job 沒有發佈權限，檢查 tag、install、build、test、打包；
// publish job 有 id-token: write，只下載 tarball 執行 npm publish
const buildSteps = release.jobs["build"]?.steps ?? [];
const publishJob = release.jobs["publish"];
const stepIndex = (step?: WorkflowStep) =>
  step ? buildSteps.indexOf(step) : -1;
const runStepIndex = (command: string) =>
  buildSteps.findIndex((s) => s.run?.trim().startsWith(command));

describe("RULE-014: package.json 版號是發佈的唯一依據，tag 必須與它一致", () => {
  const steps = buildSteps;
  const tagStep = steps.find((s) => s.id === "tag");
  const versionStep = steps.find(
    (s) => s.run?.includes("package.json") && s.env?.["TAG"] !== undefined,
  );
  let workdir = "";

  beforeAll(() => {
    workdir = mkdtempSync(path.join(tmpdir(), "xhtml2pug-rule014-"));
    writeFileSync(
      path.join(workdir, "package.json"),
      JSON.stringify({ version: "5.3.7" }),
    );
  });

  afterAll(() => {
    if (workdir) rmSync(workdir, { recursive: true, force: true });
  });

  const runStep = (script: string, env: Record<string, string>) =>
    spawnSync("sh", ["-c", script], {
      cwd: workdir,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: path.join(workdir, "out"), ...env },
    }).status;

  it("RULE-014 [6.0] build job 先檢查 tag，才 install、build、test、打包", () => {
    expect(tagStep?.run).toBeDefined();
    expect(versionStep?.run).toBeDefined();
    for (const command of [
      "pnpm install --frozen-lockfile",
      "pnpm run build",
      "pnpm test",
      "mkdir -p package",
    ]) {
      expect(runStepIndex(command)).toBeGreaterThan(stepIndex(versionStep));
    }
    expect(stepIndex(versionStep)).toBeGreaterThan(stepIndex(tagStep));
  });

  it("RULE-014 SEC-013 [6.0] 只有 publish job 有發佈權限，而且它只執行 npm publish", () => {
    expect(publishJob?.needs).toBe("build");
    expect(publishJob?.permissions?.["id-token"]).toBe("write");
    const commands = (publishJob?.steps ?? []).flatMap((step) =>
      step.run === undefined ? [] : [step.run.trim()],
    );
    const script = commands.join(" ; ");
    // tarball 的路徑要以 ./ 開頭：`package/x.tgz` 這種「名稱/名稱」的參數，npm 會當成 GitHub 的
    // 簡寫，改用 git 去抓（6.0.0 第一次發佈就是這樣失敗的，#113）
    expect(script).toContain("npm publish ./package/*.tgz");
    expect(script).not.toMatch(/npm publish (?!\.\/)[\w.-]+\//);
    expect(script).not.toMatch(/pnpm|npm (install|ci|run|test)/);
    const withIdToken = Object.entries(release.jobs)
      .filter(([, job]) => job.permissions?.["id-token"] !== undefined)
      .map(([name]) => name);
    expect(withIdToken).toEqual(["publish"]);
  });

  it("RULE-014 [6.0] 補發（tag、手動）時 release-please 被 skip，publish 照樣在 build 成功後執行", () => {
    // 沒寫 if 的 job 預設是 success()：上上一層（release-please）被 skip 時它也被 skip，
    // build 靠 !cancelled() 照跑，publish 卻不跑（actions/runner#2205；#106）
    // 比對完整字串：只檢查片段的話，寫成 `!cancelled() || …` 也會通過
    expect(publishJob?.if).toBe(
      "${{ !cancelled() && needs.build.result == 'success' }}",
    );
  });

  it.skipIf(!hasSh).each([
    ["v5.3.7", 0],
    ["v5.4.0-beta.1", 1],
    ["5.3.7", 1],
  ] as const)("RULE-014 [6.0] tag 格式檢查：%s → exit %i", (tag, code) => {
    expect(
      runStep(tagStep?.run ?? "exit 2", {
        GITHUB_EVENT_NAME: "workflow_dispatch",
        INPUT_TAG: tag,
      }),
    ).toBe(code);
  });

  it.skipIf(!hasSh).each([
    ["v5.3.7", 0],
    ["v5.3.8", 1],
    ["v5.4.0-beta.1", 1],
  ] as const)(
    "RULE-014 [6.0] package.json 的 version 是 5.3.7，tag %s → exit %i",
    (tag, code) => {
      expect(runStep(versionStep?.run ?? "exit 2", { TAG: tag })).toBe(code);
    },
  );
});

describe("RULE-018: 合併與發佈前的品質關卡：lint、型別檢查、建置、測試", () => {
  it("RULE-018 [6.0] package.json 的 scripts：oxlint、tsc --noEmit、tsc build、vitest", () => {
    expect(pkg.scripts).toMatchObject({
      lint: "oxlint --deny-warnings",
      typecheck: "tsc --noEmit",
      build: "tsc -p tsconfig.build.json",
      test: "vitest run",
    });
  });

  it("RULE-018 [6.0] CI 依序執行 install、lint、typecheck、build、test，再用 NODE_ENV=production 跑一次 test", () => {
    const runs = (ci.jobs["test"]?.steps ?? []).flatMap((s) =>
      s.run ? [[s.run.trim(), s.env?.["NODE_ENV"]]] : [],
    );
    expect(runs).toEqual([
      ["pnpm install --frozen-lockfile", undefined],
      ["pnpm lint", undefined],
      ["pnpm typecheck", undefined],
      ["pnpm run build", undefined],
      ["pnpm test", undefined],
      // @vue/compiler-dom 依 NODE_ENV 選 build，production 也要跑過（#102）
      ["pnpm test", "production"],
    ]);
  });

  it("RULE-018 [6.0] 有型別錯誤時 Vitest 照樣執行，只有 tsc 擋得下來", async () => {
    // Vitest 只轉譯、不檢查型別。路徑放在變數裡，讓 pnpm typecheck 不把 fixture 拉進來檢查
    const fixturePath = "../fixtures/type-error/index.ts";
    const fixture = (await import(fixturePath)) as { count: unknown };
    expect(fixture.count).toBe("not a number");
    // typecheck 用的 tsc 擋下來
    const result = runTsc("test/fixtures/type-error");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("TS2322");
  });
});

// C-10：瀏覽器打包可用。Vite 用的是 @vue/compiler-dom 的 esm-bundler 版（production）
const buildBrowserBundle = async (): Promise<string> => {
  const { build } = await import("vite");
  const result = await build({
    configFile: false,
    root: ROOT,
    logLevel: "silent",
    mode: "production",
    build: {
      write: false,
      minify: false,
      rolldownOptions: {
        input: fromRoot("dist", "index.js"),
        // app build 預設不保留進入點的匯出；這裡要確認 convert 有被打包進來
        preserveEntrySignatures: "strict",
      },
    },
  });
  return (Array.isArray(result) ? result : [result])
    .flatMap((output) => ("output" in output ? output.output : []))
    .flatMap((chunk) => (chunk.type === "chunk" ? [chunk.code] : []))
    .join("\n");
};

describe("RULE-038: 發佈套件的對外契約：單一 ESM 進入點、型別檔與 CLI 指令", () => {
  beforeAll(() => {
    const build = runTsc("tsconfig.build.json");
    if (build.status !== 0) {
      throw new Error(`build failed:\n${build.stdout}${build.stderr}`);
    }
  });

  it("RULE-038 [6.0] package.json 的出口欄位（AI_NATIVE_SPEC.md §3 IN-3）", () => {
    expect(pkg.name).toBe("@finpo/xhtml2pug");
    expect(pkg.type).toBe("module");
    expect(pkg.exports).toEqual({
      ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
      "./package.json": "./package.json",
    });
    expect(pkg.bin).toEqual({ xhtml2pug: "bin/xhtml2pug.js" });
    expect(pkg.files).toEqual(["dist", "bin", "LICENSE"]);
  });

  it("RULE-038 [6.0] 執行期只依賴 @vue/compiler-dom 與 entities（SEC-014）", () => {
    expect(Object.keys(pkg.dependencies).toSorted()).toEqual([
      "@vue/compiler-dom",
      "entities",
    ]);
  });

  it("RULE-038 [6.0] 函式庫不匯入任何 node: 模組；只有 cli.ts 用", () => {
    const sources = readdirSync(fromRoot("src"), {
      recursive: true,
      encoding: "utf8",
    }).filter((f) => f.endsWith(".ts") && path.basename(f) !== "cli.ts");
    expect(sources.length).toBeGreaterThan(10);
    for (const file of sources) {
      expect(readText(path.join("src", file)), file).not.toMatch(
        /from\s+["']node:|import\(\s*["']node:/,
      );
    }
  });

  it("RULE-038 [6.0] tsc 輸出 dist/index.js、dist/index.d.ts、dist/cli.js", () => {
    for (const file of ["index.js", "index.d.ts", "cli.js", "cli.d.ts"]) {
      expect(existsSync(fromRoot("dist", file)), file).toBe(true);
    }
  });

  it("RULE-038 [6.0] ESM import 與 require(esm) 都能載入，匯出 convert 與 ConvertError", async () => {
    const esm = (await import(
      pathToFileURL(fromRoot("dist", "index.js")).href
    )) as Record<string, unknown>;
    expect(typeof esm["convert"]).toBe("function");
    expect(typeof esm["ConvertError"]).toBe("function");

    const require = createRequire(fromRoot("package.json"));
    const cjs = require(fromRoot("dist", "index.js")) as Record<
      string,
      unknown
    >;
    expect(typeof cjs["convert"]).toBe("function");
  });

  it("RULE-038 [6.0] 使用端以套件名稱匯入時，型別取自 dist/index.d.ts", () => {
    const result = runTsc("test/fixtures/consumer");
    expect(result.stdout + result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  // TS 的 moduleResolution: node（node10）與舊的打包工具不讀 exports，只看頂層 main / types。5.3.7 有這兩個
  // 欄位，舊的 Vue / webpack 專案常用這個設定（#107）。這裡的 TypeScript 7 已經拿掉 node10、無法直接編譯，
  // 改成檢查兩個欄位與 exports 指向同樣、而且存在的檔案（TS 6 的實際編譯結果記在 #107 的 PR）
  it("RULE-038 [6.0] 頂層 main / types 與 exports 指向同樣的檔案（給不讀 exports 的舊解析方式）", () => {
    const entry = (
      pkg.exports as Readonly<Record<string, Readonly<Record<string, string>>>>
    )["."];
    expect(pkg.main).toBe(entry?.["default"]);
    expect(pkg.types).toBe(entry?.["types"]);
    for (const file of [pkg.main, pkg.types]) {
      expect(existsSync(fromRoot(file ?? "(missing)"))).toBe(true);
    }
  });

  it("RULE-038 [6.0] npm pack 只含 dist、bin、README、package.json（沒有原始碼與測試）", () => {
    const pack = spawnSync("npm pack --dry-run --json --ignore-scripts", {
      cwd: ROOT,
      encoding: "utf8",
      shell: true,
    });
    expect(pack.status).toBe(0);
    const [{ files }] = JSON.parse(pack.stdout) as [
      { files: { path: string }[] },
    ];
    const paths = files.map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "package.json",
        "README.md",
        "bin/xhtml2pug.js",
        "dist/index.js",
        "dist/index.d.ts",
        "dist/cli.js",
      ]),
    );
    expect(
      paths.filter((p) => /^(src|test|data|node_modules)\//.test(p)),
    ).toEqual([]);
  });

  it("RULE-038 [6.0] 發佈內容包含 LICENSE（C-12）", () => {
    expect(existsSync(fromRoot("LICENSE"))).toBe(true);
  });

  it("RULE-038 [6.0] build 出來的 convert('<p class=\"a\">hi</p>', { bodyLess: true }) 是 p.a hi", async () => {
    const { convert } = (await import(
      pathToFileURL(fromRoot("dist", "index.js")).href
    )) as typeof import("../../src/index.ts");
    expect(convert('<p class="a">hi</p>', { bodyLess: true })).toBe("p.a hi\n");
  });

  it("RULE-038 [6.0] CLI 指令：echo '<p class=\"a\">hi</p>' | xhtml2pug --bodyLess", () => {
    expect(
      runNode(
        fromRoot("bin", "xhtml2pug.js"),
        ["--bodyLess"],
        '<p class="a">hi</p>',
      ),
    ).toEqual({ code: 0, stdout: "p.a hi\n\n", stderr: "" });
  });

  // 讀的一方先關閉（`xhtml2pug < big.html | head -1`）時，之後的寫入是 EPIPE。5.3.7 安靜結束；
  // 沒處理 stdout 的 error 時會印出 stack 與絕對路徑（#108）
  it("RULE-019 [6.0] 讀的一方先關閉輸出時安靜結束：stderr 空白、exit 0", async () => {
    const child = spawn(
      process.execPath,
      [fromRoot("bin", "xhtml2pug.js"), "--bodyLess"],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    // 讀到第一段輸出就關掉（輸出遠大於管線的緩衝區，後面的寫入一定失敗）
    child.stdout.once("data", () => child.stdout.destroy());
    child.stdin.end("<p>x</p>\n".repeat(200_000));
    const code = await new Promise<number | null>((resolve) => {
      child.on("close", resolve);
    });
    expect(stderr).toBe("");
    expect(code).toBe(0);
  });

  it("RULE-038 [6.0] Vite 的瀏覽器 production build 能打包 dist/：不需要 node: 模組，NODE_ENV 已替換", async () => {
    const code = await buildBrowserBundle();
    expect(code).toContain("function convert(");
    expect(code).not.toContain("__vite-browser-external");
    expect(code).not.toMatch(/process\.env\.NODE_ENV/);
  });

  // REIMAGINED_ARCHITECTURE.md §5（審查 M2）：esm-bundler 版的 Vue 預設用 innerHTML 解碼 entity
  // （DOM sink，也需要 document），production 版的錯誤訊息是網址。打包後的程式直接在 Node 執行：
  // 沒有 document，用到 innerHTML 解碼就會丟錯
  it("RULE-036 RULE-019 [6.0] 打包版的 vue parser 不用 innerHTML 解碼，錯誤訊息不是網址", async () => {
    const code = await buildBrowserBundle();
    const dir = mkdtempSync(path.join(tmpdir(), "xhtml2pug-browser-"));
    try {
      const file = path.join(dir, "bundle.mjs");
      writeFileSync(file, code);
      const bundled = (await import(pathToFileURL(file).href)) as {
        convert: typeof import("../../src/index.ts").convert;
      };
      const html =
        "<p>a &amp; b<textarea>&lt;x&gt;</textarea>{{ a &amp;&amp; b }}</p>";
      const options = { bodyLess: true, parser: "vue" } as const;
      expect(bundled.convert(html, options)).toBe(convertSource(html, options));
      expect(() => bundled.convert("<div><p></div>", options)).toThrow(
        "Element is missing end tag.",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("RULE-039: 支援的 Node.js 執行環境範圍（6.0：>=22.12.0，CI 跑 22、24、26）", () => {
  it("RULE-039 [6.0] engines 是 >=22.12.0", () => {
    expect(pkg.engines).toEqual({ node: ">=22.12.0" });
  });

  it.each([
    ["20.18.0", false],
    ["20.19.0", false],
    ["21.7.0", false],
    ["22.11.0", false],
    ["22.12.0", true],
    ["24.23.0", true],
    ["26.14.0", true],
  ] as const)("RULE-039 [6.0] Node %s 符合 engines：%s", (version, ok) => {
    const minimum = pkg.engines.node.replace(/^>=/, "");
    expect(versionAtLeast(version, minimum)).toBe(ok);
  });

  it("RULE-039 [6.0] 執行測試的 Node 本身符合 engines", () => {
    expect(versionAtLeast(process.versions.node, "22.12.0")).toBe(true);
  });

  it("RULE-039 [6.0] CI 跑 Node 22、24、26", () => {
    expect(ci.jobs["test"]?.strategy?.matrix?.node).toEqual([22, 24, 26]);
  });

  it("RULE-039 [6.0] 編譯 target 是 ES2023，配合 Node 22.12 的下限", () => {
    const tsconfig = JSON.parse(
      readText("tsconfig.json")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n"),
    ) as { compilerOptions: { target: string } };
    expect(tsconfig.compilerOptions.target.toLowerCase()).toBe("es2023");
  });
});

describe("RULE-040: 不執行依賴套件的 build script（供應鏈安裝政策）", () => {
  const workspace = parseYaml(readText("pnpm-workspace.yaml")) as Record<
    string,
    unknown
  >;
  const allowBuilds = (workspace["allowBuilds"] ?? {}) as Record<
    string,
    unknown
  >;

  it("RULE-040 [6.0] 用 package.json 的 packageManager 鎖定 pnpm 12.26.0，並有 lockfile", () => {
    expect(pkg.packageManager).toBe("pnpm@12.26.0");
    expect(existsSync(fromRoot("pnpm-lock.yaml"))).toBe(true);
  });

  it("RULE-040 [6.0] allowBuilds 逐一明確寫 true / false；沒有關掉嚴格模式或一律允許", () => {
    for (const [name, allowed] of Object.entries(allowBuilds)) {
      expect(typeof allowed, name).toBe("boolean");
    }
    expect(workspace["strictDepBuilds"]).not.toBe(false);
    expect(workspace["dangerouslyAllowAllBuilds"]).not.toBe(true);
  });

  // 最短發佈期限的例外只能是自家套件的確切版本：放行整個套件名稱，等於之後每個新版本都不受期限保護
  it("RULE-040 [6.0] minimumReleaseAgeExclude 只放行 @finpo/xhtml2pug 的確切版本", () => {
    const excluded = (workspace["minimumReleaseAgeExclude"] ?? []) as unknown[];
    for (const entry of excluded) {
      expect(entry).toMatch(/^@finpo\/xhtml2pug@\d+\.\d+\.\d+$/);
    }
    expect(workspace["minimumReleaseAge"]).toBeUndefined();
  });

  it("RULE-040 [6.0] 已安裝且帶 install script 的套件，都在 allowBuilds 明確決定", () => {
    const store = fromRoot("node_modules", ".pnpm");
    const withScripts = new Set<string>();
    for (const entry of readdirSync(store)) {
      const modules = path.join(store, entry, "node_modules");
      if (!existsSync(modules)) continue;
      for (const name of readdirSync(modules)) {
        const names = name.startsWith("@")
          ? readdirSync(path.join(modules, name)).map((n) => `${name}/${n}`)
          : [name];
        for (const pkgName of names) {
          const manifest = path.join(modules, pkgName, "package.json");
          if (!existsSync(manifest)) continue;
          const { scripts = {} } = JSON.parse(
            readFileSync(manifest, "utf8"),
          ) as { scripts?: Record<string, string> };
          if (
            scripts["preinstall"] ||
            scripts["install"] ||
            scripts["postinstall"]
          ) {
            withScripts.add(pkgName);
          }
        }
      }
    }
    for (const name of withScripts) {
      expect(Object.keys(allowBuilds), name).toContain(name);
    }
  });
});
