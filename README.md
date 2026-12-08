# xhtml2pug

Converts **HTML** and **Vue** like syntax to **Pug** templating language.

## About this project

This package is based on [dimensi/xhtml2pug](https://github.com/dimensi/xhtml2pug) by Nikita Nafranets (MIT license). The original project has not been maintained since 2022 (its last release is v4.0.2), so FINPO forked it in 2025 to fix the bugs that made it hard to use (versions 5.x).

Version 6.0 is a rebuild: the parser, the whitespace handling and the Pug writer were rewritten from the behavior of 5.3.7, as a single ESM package with no fork-era build tooling. The output is the same as 5.3.7 except for the fixes listed in [MIGRATION.md](MIGRATION.md).

- What this package adds to the original: [FEATURES.md](FEATURES.md)
- Upgrading from 5.x: [MIGRATION.md](MIGRATION.md)
- License: MIT, keeping the original copyright ([LICENSE](LICENSE))

由於原專案自 2022 年後已無人維護，並且有一些 Bug 導致使用上困難，FINPO 於 2025 年 fork 修正（5.x）。6.0 依 5.3.7 的行為重建成單一 ESM 套件，與原專案的差異見 [FEATURES.md](FEATURES.md)。

## Requirements

- Node.js `>=22.12.0`. CI tests Node.js 22, 24 and 26.
- The package is ESM only. `require("@finpo/xhtml2pug")` also works, through Node.js `require(esm)`.
- In a browser bundle, the bundler must replace `process.env.NODE_ENV` (Vite, webpack and esbuild do). `@vue/compiler-dom`, used by the `vue` parser, reads it.

Turns this

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <title>Hello World!</title>
  </head>
  <body>
    <div id="content">
      <h1 class="title">Hello World!</h1>
    </div>
  </body>
</html>
```

Into this

```pug
doctype html
html(lang='en')
  head
    title Hello World!
  body
    #content
      h1.title Hello World!
```

## Install

Get it on [npm](https://www.npmjs.com/package/@finpo/xhtml2pug):

```bash
# CLI
npm install -g @finpo/xhtml2pug

# library
npm install @finpo/xhtml2pug
```

## Usage

### CLI

Reads HTML from stdin (redirect a file with `<`) and writes Pug to stdout:

```bash
# from a file
xhtml2pug < example.html

# use pipe
echo '<h1>foo</h1>' | xhtml2pug
```

Write output to a file:

```bash
xhtml2pug < example.html > example.pug
```

The exit code is `0` on success and `1` when an option is unknown or invalid, or when the conversion fails. Errors are printed as one line on stderr: `xhtml2pug: <message>`, with the line and column for template errors. With empty input, the help is printed on stderr and the exit code is `0`.

### Cli Options

```text
Usage: xhtml2pug [options] < input.html > output.pug

Options:
  -b, --bodyLess             Don't wrap into html > body        [default: false]
  -t, --tabs                 Use tabs as indent                 [default: false]
  -s, --spaces <n>           Number of spaces for indent            [default: 2]
  -a, --attrComma            Commas in attributes               [default: false]
  -e, --encode               Encode html characters; --no-encode to disable
                                                                 [default: true]
  -q, --doubleQuotes         Use double quotes for attributes   [default: false]
  -i, --inlineCSS            Place all classes in class attribute
                                                                [default: false]
  -c, --classesAtEnd         Place all classes after attributes [default: false]
  -p, --parser <html|vue>    html for any standard html, vue for any vue-like
                             html                                [default: html]
  -w, --preserveWhitespace   Preserve whitespaces and indentation in text nodes
                                                                [default: false]
  -u, --unescapedAttributes  Output attributes in unescaped (!=) format
                                                                [default: false]
      --escapeInterpolation  Escape Pug interpolation (#{, !{, #[) in text,
                             blocks and comments                [default: false]
      --help                 Show help
      --version              Show version number
```

`--spaces` must be an integer from 1 to 32. Options are case-sensitive and positional arguments are not accepted (`xhtml2pug index.html` is an error; use `xhtml2pug < index.html`).

### Programmatically

```js
import { convert, ConvertError } from "@finpo/xhtml2pug";

const html = '<header><h1 class="title">Hello World!</h1></header>';
const pug = convert(html, { symbol: "\t" });
```

### Api Options

`convert(html: string, options?: Options): string`

Two defaults differ from the CLI: `attrComma` and `doubleQuotes` are `true` in the API and `false` in the CLI.

```ts
import type { Options } from "@finpo/xhtml2pug";

interface Options {
  /** Don't wrap into html > body. Default false */
  bodyLess?: boolean;
  /** Commas in attributes. Default true */
  attrComma?: boolean;
  /** Encode html characters. Default true */
  encode?: boolean;
  /** Use double quotes for attributes. Default true */
  doubleQuotes?: boolean;
  /** Place all classes in class attribute. Default false */
  inlineCSS?: boolean;
  /** Symbol for indents, can be anything. Default two spaces */
  symbol?: string;
  /** "html" for any standard html, "vue" for any vue-like html. Default "html" */
  parser?: "html" | "vue";
  /** Place all classes after attributes. Default false */
  classesAtEnd?: boolean;
  /** Preserve whitespaces and indentation in text nodes. Default false */
  preserveWhitespace?: boolean;
  /** Output attributes in unescaped (!=) format. Default false */
  unescapedAttributes?: boolean;
  /** Escape Pug interpolation (#{, !{, #[) in text, blocks and comments. Default false */
  escapeInterpolation?: boolean;
}
```

- An option set to `undefined` uses its default. Only the options above are read; other keys are ignored.
- `convert` throws a `TypeError` when `html` is not a string, when `options` is not an object, when `parser` is not `"html"` or `"vue"`, or when `symbol` is not a string.
- The `vue` parser throws a `ConvertError` on the first template error. It is a `SyntaxError` with the message of `@vue/compiler-dom` (`Element is missing end tag.`), its error `code`, and `loc` (`start` and `end`, each with `line`, `column` and `offset`).

Without `bodyLess`, if the input has no `<html>` element, it is wrapped into `html > body`: a leading `<!DOCTYPE>` (and comments around it) stays outside, a top-level `<head>` is kept, and everything else (including the content of a top-level `<body>`) goes into `body` in its original order. The `vue` parser drops `<!DOCTYPE>`, since Vue templates do not have one.

### Whitespace

The output renders to the same visible text as the input:

- Whitespace between inline content is kept as one space: a `| ` line between elements, or one space at the start or end of a text line (`<p>Hello <a>link</a> world</p>` becomes `p Hello ` / `a link` / `|  world`).
- Whitespace that a browser does not show is dropped: next to block-level elements (the elements the [HTML rendering rules](https://html.spec.whatwg.org/multipage/rendering.html) display as `block`, `list-item` or `table-*`, such as `div`, `p`, `li`, `h1`, `td`), next to `br`, and at the start and end of an element (inside an inline element, it is kept when inline content is right outside it: `a<code> b</code>`). Comments, `script`, `style` and elements that are not displayed (`head`, `template`, …) are skipped when looking at what is next to the whitespace. Unknown elements and Vue components count as inline. A `display` set by `class` or `style` is not taken into account.
- With the `vue` parser, Vue decides which whitespace-only text to keep (`whitespace: "condense"`), and every one it keeps is written as a `| ` line.
- The text of `pre`, `textarea` and `listing` is written as it is, with its indentation and line breaks.
- Only ASCII whitespace (tab, line feed, form feed, carriage return, space) is trimmed. NBSP and other characters are content.
- The content of `script` and `style` keeps its relative indentation; only the leading and trailing blank lines and the indentation common to all lines are removed.

### Escaping

Everything taken from the HTML is written to Pug as data, never as Pug syntax:

- Attribute values are JS string literals. Backslashes, the surrounding quote, carriage returns, line separators, and (in multi-line values) backticks and `${` are escaped, so a value comes back unchanged when the Pug is rendered. Characters that are invisible or look like an ordinary space (control characters, tabs, NBSP and other non-ASCII spaces, zero-width and bidirectional control characters, the BOM) are written as escapes such as `\u00a0` so they can be seen in the Pug; the zero-width joiner and non-joiner used by emoji and some scripts, and the ideographic space, are kept as they are. With `unescapedAttributes`, a double quote, `<` and `>` inside a value are written as `&quot;`, `&lt;` and `&gt;`, so the value cannot end the attribute early or turn into markup. Browsers and Vue decode them back.
- Character references in attribute values (`&amp;`, `&quot;`, `&#169;`, …) are decoded following the HTML rules, because Pug escapes attribute values again when rendering (`href="?a=1&amp;b=2"` becomes `a(href="?a=1&b=2")`). With `unescapedAttributes`, both parsers keep the original text, since Pug writes it out as it is (the `vue` parser still collapses whitespace in `class`, as Vue does).
- The `#id` / `.class` shorthand is used only for plain identifiers. Any other value is written as a normal attribute (`div(id="a.b")`, `p(class="md:flex w-1/2")`).
- Attribute names used by HTML and by Vue, Angular, Alpine, Lit and Svelte (`@click`, `:href`, `#default`, `*ngIf`, `[(ngModel)]`, `?disabled`, `on:click|once`) and non-ASCII names are written as they are. A name containing other punctuation (`!`, `,`, `+`, `;`, unbalanced brackets) is quoted: `div('a!b'="1")`. Without commas between attributes (`attrComma: false`), a name that starts with an operator character is quoted too (`'[prop]'="x"`), because Pug would otherwise read it as part of the previous value.
- An attribute is dropped when its name cannot be written safely even in quotes: it is empty, or contains a double quote, a backslash, whitespace, `=`, `>`, `/`, or control, line-separator or other invisible characters (zero-width, bidirectional controls, non-ASCII spaces; as for values, the zero-width joiner / non-joiner and the ideographic space are allowed). Pug copies an attribute name as it is into the code it generates and into the HTML it renders, so these characters would end up as code or as extra attributes.
- When a name appears more than once on a tag, only the first attribute is kept (the HTML rule). Pug refuses duplicate attributes. With the `html` parser, names are compared case-insensitively (`ID` and `id` are the same attribute); with the `vue` parser they are case-sensitive.
- A tag name that is not a plain identifier, that Pug would read as a keyword (`if`, `each`, `include`, `block`, …), or that is the name of an `Object.prototype` property (`constructor`, `__proto__`, …) is written as a string: `#{"my.tag"}`, `#{"if"}`.
- A lone carriage return in text, comments, `script` and `style` is treated as a line break, as Pug does.

Interpolation is **not** escaped by default: `#{…}`, `!{…}` and `#[…]` in the HTML are still Pug interpolation when the output is rendered. With `escapeInterpolation: true` (CLI `--escapeInterpolation`), a backslash is written before each `#{`, `!{` and `#[` in text, in the content of `script` and `style`, and in multi-line comments, so the rendered HTML shows them as they were. Attribute values and single-line comments are not changed: Pug does not interpolate them. Turn it on whenever the HTML is not trusted.

### The html parser

The `html` parser reads tags, end tags, comments and the end of `script` / `style` the way browsers do: names end only at ASCII whitespace, `/` or `>`; `</` starts an end tag only when a letter follows; `<!x>`, `<?x>` and `<![CDATA[…]]>` are comments; unquoted attribute values may contain `/`.

It is still not a spec-compliant HTML parser: on other malformed markup (for example `<<a>`, or a tag that is never closed) it keeps the behavior of 5.x, which can differ from a browser, so an attribute that is harmless in the browser can come out as several attributes. Parsing and re-serializing the HTML first is **not** enough (for example, an attribute name starting with `=` survives it). If the HTML is not trusted, run it through an allow-list sanitizer that removes attributes with unusual names before converting, or use the `vue` parser, which rejects such markup.

### Limits

There is no limit on the input. The conversion runs in linear time and does not use recursion, so deep nesting does not overflow the stack, but:

- The output grows with the input size times the nesting depth (every line is indented).
- With the `vue` parser, a tag with a very large number of attributes takes quadratic time (Vue checks for duplicate attributes).

Limit the input size yourself when it comes from untrusted sources.

## License

[MIT](LICENSE). Copyright (c) 2021 Nikita Nafranets; Copyright (c) 2025-2026 FINPO.
