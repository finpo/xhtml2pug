// 設定檔用 .js：.ts 的設定檔要另外裝 ts-node 才讀得到。
/** @type {import("jest").Config} */
export default {
  preset: "ts-jest",
  coverageProvider: "v8",
  // Claude Code 的 worktree 裡是另一份 repo，不要一起跑（它的打包測試會在那邊 build）
  modulePathIgnorePatterns: ["<rootDir>/.claude/"],
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/.claude/"],
};
