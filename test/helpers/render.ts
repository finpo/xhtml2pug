import pug from "pug";

/** pug.render；片段也用 doctype html（AI_NATIVE_SPEC.md §3 PugSource 的 x-render-with） */
export function renderPug(
  source: string,
  locals: Readonly<Record<string, unknown>> = {},
): string {
  return pug.render(source, { doctype: "html", ...locals });
}

export interface FlagRender {
  readonly html: string;
  readonly flagCalls: number;
}

/**
 * render 時傳入 flag()。escapeInterpolation（SEC-001、SEC-002）、RULE-008、RULE-010 的驗收要求
 * 原文裡的 flag() 一次也不被呼叫：被呼叫就表示原文的內容被 Pug 當成程式執行了。
 */
export function renderWithFlag(source: string): FlagRender {
  let flagCalls = 0;
  const html = renderPug(source, {
    flag: () => {
      flagCalls += 1;
      return "FLAG";
    },
  });
  return { html, flagCalls };
}
