// 設定檔用 .js：.ts 的設定檔要另外裝 ts-node 才讀得到。
/** @type {import("jest").Config} */
export default {
  preset: "ts-jest",
  coverageProvider: "v8",
};
