// @ts-check
// 格式交給 Prettier，eslint-config-prettier 關掉跟它重疊的規則（放最後）。
// 原本的 eslint-config-standard 只支援 ESLint 8，改用 ESLint 與 typescript-eslint 的 recommended。
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  // .claude/：Claude Code 的 worktree，裡面是另一份 repo
  { ignores: ["**/dist/", ".parcel-cache/", "coverage/", ".claude/"] },
  {
    files: ["**/*.{js,ts}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
