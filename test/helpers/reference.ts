// 參照版 5.3.7（devDependency 的 npm alias：xhtml2pug-5 = npm:@finpo/xhtml2pug@5.3.7）。
// 「保留」的規則直接拿它的輸出當期望值；「刻意修正」的規則用它記錄 5.3.7 原本的行為。
import { spawnSync } from "node:child_process";

import { convert as convert537 } from "xhtml2pug-5";

import { fromRoot, ROOT } from "./paths.ts";

type ReferenceOptions = Parameters<typeof convert537>[1];

/** 5.3.7 的 convert()。選項收寬鬆的物件：也要能傳 6.0 新增或 5.x 內部的鍵，記錄 5.3.7 的反應 */
export function reference(
  html: string,
  options: Readonly<Record<string, unknown>> = {},
): string {
  return convert537(html, options as ReferenceOptions);
}

/** 執行 5.3.7 的 convert()，回傳丟出的錯誤（沒丟錯時測試失敗） */
export function referenceError(
  html: string,
  options: Readonly<Record<string, unknown>> = {},
): unknown {
  try {
    reference(html, options);
  } catch (error) {
    return error;
  }
  throw new Error("5.3.7 did not throw");
}

/**
 * 在子 process 裡執行 5.3.7 的 convert()。@vue/compiler-dom 在載入時依 NODE_ENV 選 build，
 * 要觀察 NODE_ENV=production 的行為（RULE-036）只能另開 process。
 */
export function referenceInChildProcess(
  html: string,
  options: Readonly<Record<string, unknown>>,
  env: Readonly<Record<string, string>>,
): string {
  const code = [
    'const { convert } = await import("xhtml2pug-5");',
    "const [html, options] = JSON.parse(process.argv[1]);",
    "process.stdout.write(convert(html, options));",
  ].join("\n");
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", code, JSON.stringify([html, options])],
    { cwd: ROOT, encoding: "utf8", env: { ...process.env, ...env } },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}

/** 5.3.7 的 CLI 進入點 */
export const REFERENCE_BIN: string = fromRoot(
  "node_modules",
  "xhtml2pug-5",
  "bin",
  "xhtml2pug.js",
);
