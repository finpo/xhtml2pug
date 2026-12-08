// 故意的型別錯誤（RULE-018）：Vitest 只轉譯、不檢查型別，這種錯誤只有 tsc --noEmit 擋得下來
export const count: number = "not a number";
