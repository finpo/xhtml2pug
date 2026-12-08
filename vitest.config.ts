import { defineConfig, type ViteUserConfig } from "vitest/config";

const config: ViteUserConfig = defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // RULE-038 的套件測試會跑 tsc build 與 npm pack；CLI 參照測試會啟動 5.3.7 的 bin
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});

export default config;
