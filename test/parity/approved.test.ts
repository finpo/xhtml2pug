// approved.ts 的分類條件本身的測試。
// RULE-036（#102）：5.3.7 與 6.0 在測試裡共用同一份 @vue/compiler-dom，它依載入時的 NODE_ENV 選 build；
// production build 不保留註解，所以用 NODE_ENV=production 跑測試時，5.3.7 的 vue parser 會丟掉註解，
// 6.0 依 RULE-036 一律保留（MIGRATION.md）。這個差異只在 production、vue parser 時歸類，且只抹平註解區塊。
import { afterEach, describe, expect, it, vi } from "vitest";

import { classifyDifference } from "./approved.ts";

const VUE = { parser: "vue" } as const;
// 5.3.7 在 production 丟掉註解；6.0 保留（多行註解寫成 `//` 加縮排的區塊）
const withComment = {
  html: "<div><!-- a\n  b --><p>x</p><!-- c --></div>",
  options: VUE,
  expected: "div\n  p x\n",
  actual: "div\n  //\n    a\n    b\n  p x\n  // c\n",
};

describe("RULE-036：NODE_ENV=production 時 5.3.7 的 vue parser 丟掉註解（#102）", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("RULE-036 production、vue parser：只差 Pug 註解區塊時歸到 RULE-036", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(classifyDifference(withComment)).toBe("RULE-036");
  });

  it("RULE-036 非 production：註解的差異不歸類（兩邊都該保留註解）", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(classifyDifference(withComment)).toBeUndefined();
  });

  it("RULE-036 html parser：production 下也不歸類", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(classifyDifference({ ...withComment, options: {} })).toBeUndefined();
  });

  it("RULE-036 production：註解以外還有差異時分類不了", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(
      classifyDifference({ ...withComment, actual: "div\n  // a\n  p y\n" }),
    ).toBeUndefined();
  });

  it("RULE-036 production：script. 文字區塊裡 `//` 開頭的行是內容，不當成註解抹掉", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(
      classifyDifference({
        html: "<div></div>",
        options: VUE,
        expected: "div\n  script.\n    // a\n",
        actual: "div\n  script.\n    // b\n",
      }),
    ).toBeUndefined();
  });

  it("RULE-036 production：註解在最後時，結尾換行照樣比", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(
      classifyDifference({
        ...withComment,
        expected: "div\n  p x\n",
        actual: "div\n  p x\n  //\n    c\n",
      }),
    ).toBe("RULE-036");
  });
});
