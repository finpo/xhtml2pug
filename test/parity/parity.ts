// 6.0 與參照版 5.3.7 的逐案比對（REIMAGINED_ARCHITECTURE.md §4.4、§8）。
import { convert, type Options } from "../../src/index.ts";
import { reference } from "../helpers/reference.ts";
import { classifyDifference } from "./approved.ts";

/** 與 analysis 的比對工具（harness/run.mjs）相同的 10 組選項；parser 另外兩種各跑一次 */
export const OPTION_SETS: readonly Readonly<Record<string, unknown>>[] = [
  {},
  { bodyLess: true },
  { attrComma: false, doubleQuotes: false },
  { encode: false },
  { inlineCSS: true },
  { classesAtEnd: true },
  { preserveWhitespace: true },
  { unescapedAttributes: true },
  { symbol: "\t" },
  {
    bodyLess: true,
    attrComma: false,
    doubleQuotes: false,
    encode: false,
    inlineCSS: true,
    classesAtEnd: true,
    preserveWhitespace: true,
    unescapedAttributes: true,
    symbol: "    ",
  },
];

export const PARSERS = ["html", "vue"] as const;

function outcome(run: () => string): { ok: string } | { error: unknown } {
  try {
    return { ok: run() };
  } catch (error) {
    return { error };
  }
}

function describeError(error: unknown): string {
  return error instanceof Error
    ? `${error.constructor.name}: ${error.message}`
    : String(error);
}

/**
 * 比對一個案例。相同、或差異已由某項修正核准時回傳 undefined；否則回傳差異的說明。
 * - 5.3.7 丟 SyntaxError（vue parser）時，6.0 要丟訊息相同的 SyntaxError（ConvertError）。
 * - 5.3.7 丟 TypeError 是 SEC-010（`<constructor>` 等），沒有輸出可以比，略過。
 */
export function compareWithReference(
  html: string,
  options: Readonly<Record<string, unknown>>,
): string | undefined {
  const expected = outcome(() => reference(html, options));
  const actual = outcome(() => convert(html, options as Options));

  if ("error" in expected && expected.error instanceof TypeError) {
    return undefined;
  }
  if ("ok" in expected && "ok" in actual && expected.ok === actual.ok) {
    return undefined;
  }
  if (
    "error" in expected &&
    "error" in actual &&
    expected.error instanceof SyntaxError &&
    actual.error instanceof SyntaxError &&
    expected.error.message === actual.error.message
  ) {
    return undefined;
  }

  const parityCase = {
    html,
    options,
    expected: "ok" in expected ? expected.ok : describeError(expected.error),
    actual: "ok" in actual ? actual.ok : describeError(actual.error),
  };
  return classifyDifference(parityCase) === undefined
    ? JSON.stringify(parityCase)
    : undefined;
}
