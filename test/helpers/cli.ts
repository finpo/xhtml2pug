import { spawnSync } from "node:child_process";

import { run } from "../../src/cli.ts";
import { REFERENCE_BIN } from "./reference.ts";

export interface CliResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** 6.0 的 CLI：在同一個 process 裡呼叫 run()，注入假的 stdin / stdout / stderr */
export async function runCli(
  args: readonly string[],
  stdin: string,
): Promise<CliResult> {
  let stdout = "";
  let stderr = "";
  const code = await run(args, {
    readStdin: () => Promise.resolve(stdin),
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

/** 任意 node 腳本：stdin 經 pipe 傳入 */
export function runNode(
  script: string,
  args: readonly string[],
  stdin: string,
  env: Readonly<Record<string, string>> = {},
): CliResult {
  const result = spawnSync(process.execPath, [script, ...args], {
    input: stdin,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  return {
    code: result.status ?? -1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

/** 5.3.7 的 CLI（npm alias 的 bin） */
export function runReferenceCli(
  args: readonly string[],
  stdin: string,
): CliResult {
  return runNode(REFERENCE_BIN, args, stdin);
}
