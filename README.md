# xhtml2pug

Forked from [dimensi/xhtml2pug](https://github.com/dimensi/xhtml2pug).

由於自 2022 年後原專案已經無人維護
並且有一些 Bug 問題導致使用上困難
因此 fork 修改相關問題

Since the original project has not been maintained since 2022
and there are some bug issues that make it difficult to use
therefore fork to fix related issues

Converts **HTML** and **Vue** like syntax to **Pug** templating language.  
Requires Node.js `^20.19.0` or `>=22.12.0`. Node.js 20 is end-of-life; CI tests Node.js 22, 24 and 26.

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

See `xhtml2pug --help` for more information.

### Programmatically

```js
import { convert } from "@finpo/xhtml2pug";

const html = '<header><h1 class="title">Hello World!</h1></header>';
const pug = convert(html, { symbol: '\t' });
```

### Cli Options

```bash
  -b, --bodyLess             Don't wrap into html > body
                                                      [boolean] [default: false]
  -t, --tabs                 Use tabs as indent       [boolean] [default: false]
  -s, --spaces               Number of spaces for indent   [number] [default: 2]
  -a, --attrComma            Commas in attributes     [boolean] [default: false]
  -e, --encode               Encode html characters    [boolean] [default: true]
  -q, --doubleQuotes         Use double quotes for attributes
                                                      [boolean] [default: false]
  -i, --inlineCSS            Place all classes in class attribute
                                                      [boolean] [default: false]
  -c, --classesAtEnd         Place all classes after attributes
                                                      [boolean] [default: false]
  -p, --parser               html for any standard html, vue for any vue-like
                             html
                             [string] [choices: "html", "vue"] [default: "html"]
  -w, --preserveWhitespace   Preserve whitespaces and indentation in text nodes
                                                      [boolean] [default: false]
  -u, --unescapedAttributes  Output attributes in unescaped (!=) format
                                                      [boolean] [default: false]
```

### Api Options

`convert(html: string, options?: Partial<PublicOptions>): string`

Two defaults differ from the CLI: `attrComma` and `doubleQuotes` are `true` in the API and `false` in the CLI.

Without `bodyLess`, if the input has no `<html>` element, it is wrapped into `html > body`: a leading `<!DOCTYPE>` (and comments around it) stays outside, a top-level `<head>` is kept, and everything else (including the content of a top-level `<body>`) goes into `body` in its original order. The `vue` parser drops `<!DOCTYPE>`, since Vue templates do not have one.

`PublicOptions` is not exported. To type an options object, use `NonNullable<Parameters<typeof convert>[1]>`.

```ts
interface PublicOptions {
  /** Don't wrap into html > body */
  bodyLess: boolean;
  /** Commas in attributes */
  attrComma: boolean;
  /**  Encode html characters */
  encode: boolean;
  /** Use double quotes for attributes */
  doubleQuotes: boolean;
  /** Place all classes in class attribute */
  inlineCSS: boolean;
  /** Symbol for indents, can be anything */
  symbol: string;
  /** Html for any standard html, vue for any vue-like html */
  parser: "html" | "vue";
  /** Place all classes after attributes */
  classesAtEnd: boolean;
  /** Preserve whitespaces and indentation in text nodes */
  preserveWhitespace: boolean;
  /** Output attributes in unescaped (!=) format */
  unescapedAttributes: boolean;
}
```

### Escaping

Everything taken from the HTML is written to Pug as data, never as Pug syntax:

- Attribute values are JS string literals. Backslashes, the surrounding quote, carriage returns, line separators, and (in multi-line values) backticks and `${` are escaped, so a value comes back unchanged when the Pug is rendered. Characters that are invisible or look like an ordinary space (control characters, tabs, NBSP and other non-ASCII spaces, zero-width and bidirectional control characters, the BOM) are written as escapes such as `\u00a0` so they can be seen in the Pug; the zero-width joiner and non-joiner used by emoji and some scripts, and the ideographic space, are kept as they are. With `unescapedAttributes`, a double quote inside a value is written as `&quot;` so it cannot end the attribute early.
- Character references in attribute values (`&amp;`, `&quot;`, `&#169;`, …) are decoded following the HTML rules, because Pug escapes attribute values again when rendering (`href="?a=1&amp;b=2"` becomes `a(href="?a=1&b=2")`). With `unescapedAttributes`, both parsers keep the original text, since Pug writes it out as it is (the `vue` parser still collapses whitespace in `class`, as Vue does).
- The `#id` / `.class` shorthand is used only for plain identifiers. Any other value is written as a normal attribute (`div(id="a.b")`, `p(class="md:flex w-1/2")`).
- Attribute names used by HTML and by Vue, Angular, Alpine, Lit and Svelte (`@click`, `:href`, `#default`, `*ngIf`, `[(ngModel)]`, `?disabled`, `on:click|once`) and non-ASCII names are written as they are. A name containing other punctuation (`!`, `,`, `+`, `;`, unbalanced brackets) is quoted: `div('a!b'="1")`. Without commas between attributes (`attrComma: false`), a name that starts with an operator character is quoted too (`'[prop]'="x"`), because Pug would otherwise read it as part of the previous value.
- An attribute is dropped when its name cannot be written safely even in quotes: it is empty, or contains a double quote, a backslash, whitespace, `=`, `>`, `/`, or control, line-separator or other invisible characters (zero-width, bidirectional controls, non-ASCII spaces; as for values, the zero-width joiner / non-joiner and the ideographic space are allowed). Pug copies an attribute name as it is into the code it generates and into the HTML it renders, so these characters would end up as code or as extra attributes.
- When a name appears more than once on a tag, only the first attribute is kept (the HTML rule). Pug refuses duplicate attributes. With the `html` parser, names are compared case-insensitively (`ID` and `id` are the same attribute); with the `vue` parser they are case-sensitive.
- A tag name that is not a plain identifier, or that Pug would read as a keyword (`if`, `each`, `include`, `block`, …), is written as a string: `#{"my.tag"}`, `#{"if"}`.
- A lone carriage return in text, comments, `script` and `style` is treated as a line break, as Pug does.

Interpolation is **not** escaped: `#{…}`, `!{…}` and `#[…]` are still Pug interpolation when the output is rendered. This applies to text, to the content of `script` and `style`, and to multi-line comments. Escape them before converting if the HTML is not trusted.

The `html` parser is not a spec-compliant HTML parser: on malformed markup it can split attributes differently from a browser, so an attribute that is harmless in the browser can come out as several attributes. Parsing and re-serializing the HTML first is **not** enough (for example, an attribute name starting with `=` survives it). If the HTML is not trusted, run it through an allow-list sanitizer that removes attributes with unusual names before converting, or use the `vue` parser, which rejects such markup.
