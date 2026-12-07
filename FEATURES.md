# What this package adds to the original

This package is based on [dimensi/xhtml2pug](https://github.com/dimensi/xhtml2pug). The comparison below is against the original's last release, **v4.0.2** (2022-06-19); the original has not changed since.

v4.0.2 already had: the `html` and `vue` parsers, the CLI, and the options `bodyLess`, `attrComma`, `encode`, `doubleQuotes`, `inlineCSS`, `symbol` (CLI `--tabs` / `--spaces`), `parser` and `classesAtEnd`.

Versions are the first release of this package that has the item. Details of each 6.0 change are in [MIGRATION.md](MIGRATION.md).

## New options

| Option                | CLI                     | Since | What it does                                                                                                                                                                             |
| --------------------- | ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preserveWhitespace`  | `-w`                    | 5.2.0 | Keeps the whitespace and indentation of text lines.                                                                                                                                      |
| `unescapedAttributes` | `-u`                    | 5.3.0 | Writes attributes with `!=` and keeps their original text, so rendering the Pug gives back the attribute exactly as it was.                                                              |
| `escapeInterpolation` | `--escapeInterpolation` | 6.0.0 | Writes a backslash before `#{`, `!{` and `#[` in text, `script` / `style` and multi-line comments, so they are not Pug interpolation. Replaces escaping them yourself before converting. |

## Package

- Published as `@finpo/xhtml2pug`, MIT, keeping the original copyright.
- 6.0.0: one ESM entry point with type definitions; `Options`, `ConvertError`, `Position` and `SourceLocation` are exported. `require()` works through Node.js `require(esm)`.
- 6.0.0: Node.js `>=22.12.0`, tested on Node.js 22, 24 and 26.
- 6.0.0: two runtime dependencies (`entities`, `@vue/compiler-dom`). The original also depended on `hyntax`, `html-entities`, `get-stdin` and `yargs`; the HTML tokenizer is now part of the package.
- 5.3.6: works in browser bundles (Vite and others); 6.0.0 tests this with a production Vite build, and the `vue` parser no longer decodes entities through `innerHTML` in bundles.
- Releases are published from GitHub Actions with npm trusted publishing (no npm token); 6.0.0 pins every action to a commit and runs the build and tests in a job without publishing rights.

## Conversion

### Output is data, never Pug syntax (5.3.3, 5.3.7)

- Attribute values are JS string literals that come back unchanged when rendered: quotes, backslashes, line breaks, backticks and `${` are escaped; invisible characters are written as escapes such as ` `.
- The `#id` / `.class` shorthand is used only for plain identifiers.
- Attribute names that Pug cannot take as they are are quoted, and names that cannot be written safely are dropped. Duplicate attributes keep the first one, as browsers do.
- Tag names that are not plain identifiers, Pug keywords (`if`, `each`, …) or `Object.prototype` property names (6.0.0) are written as `#{"name"}`.
- Text such as `- code` or `| x` at the start of a line stays text.

### Character references

- `encode` no longer encodes character references twice (`&amp;` stays `&amp;`) and handles references with very long numbers (5.3.5).
- Character references in attribute values are decoded following the HTML rules, since Pug escapes attribute values again (5.3.5 for `vue`, 5.3.6 for `html`).
- `unescapedAttributes` keeps the original text of values with both parsers (5.3.7); 6.0.0 also writes `<` and `>` as `&lt;` and `&gt;`.

### Document structure

- When wrapping into `html > body`, a leading `<!DOCTYPE>` stays outside, and content outside `head` / `body` is no longer lost (5.3.7).
- A BOM at the start of the input is ignored; input starting with a line break before the doctype no longer throws (5.3.7).
- `class` / `style` without a value no longer render as `class="true"` (5.3.7).

### Whitespace

- Line breaks between elements are kept (5.3.1).
- 6.0.0: whitespace between inline content is kept as one space, including the space at the start or end of text next to an inline element (`<p>Hello <a>link</a> world</p>` no longer renders as `Hello linkworld`); whitespace a browser does not show is dropped.
- 6.0.0: the text of `pre`, `textarea` and `listing` is kept as it is.
- 6.0.0: only ASCII whitespace is trimmed; NBSP is content.
- 6.0.0: `script` and `style` keep their relative indentation.

### The html parser

- Comments end where browsers end them, and incomplete input no longer throws (5.3.6).
- Carriage returns in tags of CRLF files no longer break end tags or drop attributes (5.3.7).
- 6.0.0: tag names, end tags, the end of `script` / `style`, and `<!x>` / `<?x>` follow the browser rules, which fixes cases where the rendered HTML had a different structure from the input (for example `</ textarea>`).
- 6.0.0: valid HTML is no longer lost: unquoted values containing `/`, a stray `/` inside a tag, and `</x` inside `script`.

### The vue parser

- Directive values are read from the original text and decoded, and `v-pre` is kept (5.3.7).
- Comments are always kept, whatever `NODE_ENV` is (6.0.0).
- Template errors are thrown as `ConvertError` with the message, error code and location, also in production builds (6.0.0).

### Performance and robustness

- Large files with many sibling nodes convert in linear time (5.3.7).
- 6.0.0: the whole conversion runs in linear time and without recursion, so deep nesting does not overflow the stack. Compared with 5.3.7 on the test corpus (median of 40 rounds, Node.js 24): 3.1× faster with the `html` parser on a 1.3 MB file and 3.0× on 41 smaller files; 1.5× and 1.7× with the `vue` parser.

## CLI

- `--version` prints the version of this package, also when there is no input (5.3.5).
- `--tabs` ignores `--spaces`; `--spaces` must be a positive integer (5.3.5), at most 32 (6.0.0).
- The exit code is `1` when the conversion fails (5.3.5) and when an option is unknown or invalid (6.0.0).
- Errors are printed as one line, with the line and column for template errors, without a stack trace (5.3.5, 6.0.0).
- 6.0.0: no dependency on `yargs` or `get-stdin`; the help text is always in English.
