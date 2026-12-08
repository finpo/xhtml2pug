# Migrating from 5.x to 6.0

6.0 is a rebuild of 5.3.7. The output is the same as 5.3.7 for every input, except for the changes listed under [Output](#output). They were checked case by case against 5.3.7 on the test corpus (31,740 conversions) and with generated inputs.

## Requirements

- Node.js `>=22.12.0` (5.x also accepted `^20.19.0`; Node.js 20 is end-of-life).
- When Node.js 22 reaches end-of-life (2027-04-30), the minimum version will be raised in the next major release.
- The package is ESM only, as 5.x was. `require("@finpo/xhtml2pug")` works on Node.js 22.12 and later.

## API

`convert(html, options)` is unchanged. The changes are about invalid input:

| 5.x                                                                                                                     | 6.0                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A `parser` other than `"html"` (for example `"HTML"`, `"xml"`) used the Vue parser.                                     | `TypeError`. Use `"html"` or `"vue"`.                                                                 |
| An option set to `undefined` replaced the default (`symbol: undefined` threw, `parser: undefined` used the Vue parser). | `undefined` uses the default.                                                                         |
| Unknown keys replaced internal settings (`attrSep`, `level`, …).                                                        | Only the documented options are read.                                                                 |
| A non-string `html` or non-object `options` failed somewhere inside.                                                    | `TypeError` before converting.                                                                        |
| The `vue` parser threw the `SyntaxError` of `@vue/compiler-dom`.                                                        | It throws a `ConvertError`, which is still a `SyntaxError` with the same `message`, `code` and `loc`. |

Types are exported now. Replace your own declarations or `NonNullable<Parameters<typeof convert>[1]>` with:

```ts
import { convert, ConvertError, type Options } from "@finpo/xhtml2pug";
```

If you escaped Pug interpolation yourself before converting (for example by splitting the text with `hyntax` and adding backslashes), remove that and pass `escapeInterpolation: true`.

## CLI

| 5.x                                                                                                                                                                 | 6.0                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Unknown or misspelled options, kebab-case names (`--body-less`) and positional arguments were ignored: `xhtml2pug index.html` waited for stdin and exited with `0`. | They are errors: the help and one error line are printed on stderr and the exit code is `1`. |
| `--spaces` accepted any positive integer; a huge value crashed with a stack trace.                                                                                  | `--spaces` must be from 1 to 32.                                                             |
| Some errors printed a stack trace.                                                                                                                                  | Every error is one line: `xhtml2pug: <message>`.                                             |
| The help text followed the system language.                                                                                                                         | The help text is in English.                                                                 |

`--no-encode`, `--help`, `--version` and all short options work as before. The defaults of the CLI and the API still differ (`attrComma` and `doubleQuotes` are `false` in the CLI).

## Output

Each change below fixes output that did not render to the same HTML as the input.

### pre, textarea and listing (#99)

Their text is written as it is. 5.x trimmed every line and dropped line breaks between elements, so a highlighted code block (one `span` per token) became one line.

### Whitespace between inline content (#98)

```html
<p><b>a</b> <i>b</i></p>
<p>Hello <a>link</a> world</p>
```

5.x rendered `ab` and `Hello linkworld`. 6.0 writes the space as a `| ` line, or as one space at the start or end of a text line (below, the `|` line and the `p Hello` line end with a space):

```pug
p
  b a
  |
  i b
p Hello
  a link
  |  world
```

Whitespace that a browser does not show (next to `div`, `p`, `li`, `br` and other block-level elements, and at the start and end of an element unless the element is inline and inline content is right outside it, as in `a<code> b</code>`) is still dropped, and a whitespace-only text right after the tag of a block-level element (`ul  `) is no longer written. With the `vue` parser, the whitespace that Vue keeps is written as `| `.

### Non-ASCII whitespace

Only ASCII whitespace is trimmed. NBSP and other characters that JavaScript's `trim()` removes are content: a text that is only an NBSP character between two elements is no longer dropped. (A `&nbsp;` reference in text was never affected: references in text are not decoded.)

### script and style

Relative indentation is kept: only the leading and trailing blank lines and the indentation common to all lines are removed. 5.x removed the indentation of every line. A `script` or `style` with only whitespace is written without content (`script` instead of `script.` and an empty line).

### html parser: tags follow the browser rules

| Input                                                | 5.x                                                | 6.0                                                                              |
| ---------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------- |
| `<textarea>a</ textarea><p>b</p></textarea>`         | `</ textarea>` ended the textarea                  | `</ textarea>` is a comment inside the textarea, as in browsers                  |
| `<?xml version="1.0"?>`                              | text                                               | comment (`// ?xml version="1.0"?`), and a following doctype stays outside `html` |
| `<!x>`, `<![CDATA[x]]>`                              | text                                               | comment                                                                          |
| `</>`                                                | ignored                                            | ignored                                                                          |
| `</ x>`, `</1>`                                      | end tag                                            | comment                                                                          |
| `</p foo>`                                           | ignored                                            | ends `p`                                                                         |
| a tag name containing NBSP or other non-ASCII spaces | cut at that character, the rest dropped            | part of the name                                                                 |
| `</script` followed by NBSP                          | ended the script                                   | does not end it                                                                  |
| tab, form feed and carriage return inside tags       | only space, tab and line feed separated attributes | all ASCII whitespace separates attributes                                        |

### html parser: valid HTML that was lost

| Input                               | 5.x                      | 6.0                                 |
| ----------------------------------- | ------------------------ | ----------------------------------- |
| `<a href=/path/x>`                  | `a(href)`                | `a(href="/path/x")`                 |
| `<img src=a.png/>`                  | `img(src="a.png")`       | `img(src="a.png/")`, as in browsers |
| `<input type="checkbox" / checked>` | `input(type="checkbox")` | `input(type="checkbox", checked)`   |
| `<script>if(a</b) x()</script>`     | `if(a`                   | `if(a</b) x()`                      |
| `</script foo>`                     | did not end the script   | ends the script                     |

### unescapedAttributes

`<` and `>` inside values are written as `&lt;` and `&gt;` (5.x wrote them as they were). Browsers decode them, and Vue decodes attribute values when compiling, so `v-if="a > b"` still works.

### Tag names

Tags named after `Object.prototype` properties (`<constructor>`, `<__proto__>`, …) threw a `TypeError` in 5.x. They are converted and written as `#{"constructor"}`.

### vue parser comments

Comments are always kept. 5.x dropped them when `NODE_ENV` was `production`.

## Not changed

- There is no limit on the input size. The output grows with the input size times the nesting depth, and the `vue` parser takes quadratic time on a tag with a very large number of attributes. Limit the input size yourself for untrusted input.
- Other malformed HTML (for example `<<a>`, or a tag that is never closed) is converted as in 5.x.
