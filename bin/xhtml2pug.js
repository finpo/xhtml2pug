#!/usr/bin/env node
// CLI 進入點：只載入 build 出來的 dist/cli.js（REIMAGINED_ARCHITECTURE.md §2）。
// 旗標解析、stdin、錯誤格式都在 src/cli.ts。
const { main } = await import("../dist/cli.js");
await main();
