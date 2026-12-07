import { wrapIntoBase } from "./ast-helpers";
import { compileAst } from "./compile-ast";
import { buildHtmlAst } from "./html/convert-ast";
import type { ConvertOptions, PublicOptions } from "./models";
import { buildVueAst } from "./vue/convert-ast";

const setupDefaultOptions = ({
  attrComma = true,
  ...options
}: Partial<PublicOptions>): ConvertOptions => ({
  attrSep: attrComma ? ", " : " ",
  bodyLess: false,
  doubleQuotes: true,
  encode: true,
  inlineCSS: false,
  symbol: "  ",
  parser: "html",
  classesAtEnd: false,
  preserveWhitespace: false,
  unescapedAttributes: false,
  ...options,
});

export function convert(html: string, options: Partial<PublicOptions> = {}) {
  const definedOptions = setupDefaultOptions(options);

  // 開頭的 BOM 不是內容：瀏覽器解碼時就拿掉了。留著的話它變成 doctype 前面的文字，doctype 被
  // 當成「前面有內容」而包進 body（#82）；Windows 編輯器常存成有 BOM 的 UTF-8，CLI 讀進來不會去掉
  const source = html.charCodeAt(0) === 0xfeff ? html.slice(1) : html;

  const convertedAst =
    definedOptions.parser === "html"
      ? buildHtmlAst(source, !definedOptions.unescapedAttributes)
      : buildVueAst(source, !definedOptions.unescapedAttributes);

  return compileAst(
    options.bodyLess ? convertedAst : wrapIntoBase(convertedAst),
    definedOptions
  );
}
