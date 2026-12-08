// 使用端的寫法（RULE-038、介面 IN-1）：以套件名稱匯入，Options 與 ConvertError 都有匯出
import { convert, ConvertError, type Options } from "@finpo/xhtml2pug";

// undefined 當成沒給（RULE-035），使用端開了 exactOptionalPropertyTypes 也能寫
const options: Options = {
  bodyLess: true,
  attrComma: undefined,
  parser: "vue",
  escapeInterpolation: true,
};

export const pug: string = convert("<p>x</p>", options);

export const isSyntaxError: boolean =
  new ConvertError("Element is missing end tag.", 24, {
    start: { line: 1, column: 6, offset: 5 },
    end: { line: 1, column: 6, offset: 5 },
  }) instanceof SyntaxError;

// @ts-expect-error parser 只能是 "html" 或 "vue"（RULE-033）
export const invalid: string = convert("<p>x</p>", { parser: "xml" });
