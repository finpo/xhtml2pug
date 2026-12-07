import pug from "pug";

import { INVISIBLE_RANGES } from "../compile-attrs";
import { convert } from "../main";
import type { PublicOptions } from "../models";

/**
 * HTML 裡的字（屬性值、屬性名稱、id、class、標籤名稱、文字裡的換行）寫進 Pug 之後只能是資料。
 * Pug 的屬性值是 JS 運算式，名稱、簡寫、行首也各有語法；原樣搬過去的話，內容會變樣，
 * 或變成 Pug render 時執行的程式。
 *
 * 這裡拿真的 Pug 來 render：內容裡放 `flag()`，render 完檢查它有沒有被呼叫。
 */
const B = String.fromCharCode(92); // 反斜線
const CR = String.fromCharCode(13);
const NBSP = String.fromCharCode(0xa0);
const LINE_SEPARATOR = String.fromCharCode(0x2028);

type Options = Partial<PublicOptions>;

const toPug = (html: string, options: Options = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

const render = (html: string, options: Options = {}) => {
  let called = 0;
  const flag = () => {
    called += 1;
    // 內容變成迴圈時不要把測試跑掛
    if (called > 20) throw new Error("flag() 被重複呼叫");
    return "FLAG";
  };
  const source = toPug(html, options);
  const out: string = pug.render(source, { flag });
  return { source, out, called };
};

const OPTION_SETS: Array<[string, Options]> = [
  ["預設", {}],
  ["不用逗號", { attrComma: false }],
  ["不跳脫屬性", { unescapedAttributes: true }],
  ["不用逗號、不跳脫屬性", { attrComma: false, unescapedAttributes: true }],
  ["單引號", { doubleQuotes: false }],
  ["class 放屬性", { inlineCSS: true }],
  ["class 放最後", { classesAtEnd: true }],
  ["不用逗號、class 放最後", { attrComma: false, classesAtEnd: true }],
  ["vue", { parser: "vue" }],
  ["vue、不用逗號", { parser: "vue", attrComma: false }],
];

const HOSTILE_HTML: Array<[string, string]> = [
  ["值結尾反斜線，後面接名稱帶引號的屬性", `<div title="a${B}" x"+flag()+"=""></div>`],
  ["值同時有兩種引號", `<div title=a"+flag()+'b></div>`],
  ["多行值裡的模板插值", `<div title="l1\n\${flag()} \`\${flag()}\`">t</div>`],
  ["名稱以中括號開頭", `<div a="x" [flag()]="y"></div>`],
  ["名稱以小括號開頭", `<div a="x" (flag())="y"></div>`],
  ["名稱以大括號開頭", `<div a="x" {flag()}="y"></div>`],
  ["名稱以問號開頭", `<div a="x" ?flag():1></div>`],
  ["名稱以減號開頭", `<div a="x" -flag()></div>`],
  ["名稱以星號開頭", `<div a="x" *flag()></div>`],
  ["名稱以百分比開頭", `<div a="x" %flag()></div>`],
  ["名稱以直線開頭", `<div a="x" |flag()></div>`],
  ["名稱以點開頭", `<div a="x" .concat(flag())="y"></div>`],
  ["多行值後面接運算符號開頭的名稱", `<div a="x\ny" [flag()]="y"></div>`],
  ["沒有值的屬性後面接運算符號開頭的名稱", `<div a (flag())></div>`],
  ["script 的屬性", `<script a="x" [flag()]="y">var a = 1;</script>`],
  ["id 帶括號", `<div id="x(onclick=flag())">t</div>`],
  ["class 帶括號", `<p class="a(b=flag())">t</p>`],
  ["標籤名稱帶括號", `<div(title=flag())>x</div(title=flag())>`],
  ["標籤 if", `<if>flag()</if>`],
  ["標籤 unless", `<unless>flag()</unless>`],
  ["標籤 else", `<else>flag()</else>`],
  ["標籤 if-x", `<if-x>*flag()</if-x>`],
  ["標籤 each", `<each>x in [flag()]<p>a</p></each>`],
  ["標籤 for", `<for>x in [flag()]<p>a</p></for>`],
  ["標籤 while", `<while>flag()</while>`],
  ["標籤 case / when / default", `<case>flag()<when>1</when><default>x</default></case>`],
  ["標籤 include", `<include>no-such-file.pug</include>`],
  ["標籤 extends", `<extends>no-such-file.pug</extends>`],
  ["標籤 block / append / prepend", `<block>a</block><append>b</append><prepend>c</prepend>`],
  ["標籤 mixin", `<mixin>foo<p>a</p></mixin>`],
  ["標籤 yield", `<yield></yield>`],
  ["標籤 doctypex", `<doctypex>x</doctypex>`],
  ["文字裡單獨的 CR", `<p>hello${CR}- flag()</p>`],
  ["最外層文字裡單獨的 CR", `hello${CR}- flag()`],
  ["註解裡單獨的 CR", `<!-- x${CR}- flag() -->`],
  ["script 裡單獨的 CR", `<script>var a = 1;${CR}- flag()</script>`],
  ["style 裡單獨的 CR", `<style>a{}${CR}- flag()</style>`],
  ["id 重複、第二個不是識別字", `<div id="a" id="b.c">t</div>`],
  ["名稱帶雙引號、沒有值", `<div x"+flag()+">t</div>`],
  ["名稱帶雙引號、沒有值、接在別的屬性後面", `<div a="1" x"+flag()+">t</div>`],
  ["script 的屬性名稱帶雙引號、沒有值", `<script x"+flag()+">var a</script>`],
  ["指令名稱帶雙引號、沒有值", `<div :x"+flag()+">t</div>`],
  ["沒有名稱、只有值，值帶雙引號", `<div ='a"+flag()+"'>t</div>`],
];

describe.each(OPTION_SETS)("不可信的 HTML 不會變成程式（%s）", (_, options) => {
  test.each(HOSTILE_HTML)("%s", (__, html) => {
    let result: ReturnType<typeof render>;
    try {
      result = render(html, options);
    } catch (error) {
      // vue 的 parser 遇到不合法的 HTML 會在轉換時就丟錯：沒有產出 Pug，也就沒有東西會執行
      const source = (() => {
        try {
          return toPug(html, options);
        } catch {
          return null;
        }
      })();
      if (source === null) return;
      throw new Error(`Pug 編不過：${(error as Error).message}\n${source}`, {
        cause: error,
      });
    }
    expect(result.called).toBe(0);
  });
});

describe("屬性值來回之後一字不差", () => {
  const VALUES: Array<[string, string]> = [
    ["反斜線加字母", `a${B}nb${B}tc`],
    ["結尾的反斜線", `a${B}`],
    ["連續的反斜線", `a${B}${B}b`],
    ["單引號", `it's`],
    ["模板字串的符號", "a${1+1}b`c"],
    ["多行、帶模板字串的符號與反斜線", "line1\n${1+1} `x` " + B + "n"],
    ["單獨的 CR", `a${CR}b`],
    ["多行值裡的 CR 與行分隔字元", `l1
A${CR}B${LINE_SEPARATOR}C`],
    ["行分隔字元", `a${LINE_SEPARATOR}b`],
    [
      "看不見的字元",
      // 範圍內全部的字元加上 Tab
      INVISIBLE_RANGES.flatMap(([from, to]) =>
        Array.from({ length: to - from + 1 }, (_, i) => from + i),
      )
        .concat(9)
        .map((code) => `x${String.fromCharCode(code)}`)
        .join(""),
    ],
    ["Pug 的插值寫法", "#{1+1} !{1+1} #[b x]"],
    ["空字串", ""],
  ];

  describe.each(OPTION_SETS)("%s", (_, options) => {
    test.each(VALUES)("%s", (__, value) => {
      // `!=` 讓 Pug 把值原樣放回 HTML，才能逐字比對
      const { out, called } = render(`<div title="${value}"></div>`, {
        ...options,
        unescapedAttributes: true,
      });
      expect(out).toBe(`<div title="${value}"></div>`);
      expect(called).toBe(0);
    });
  });

  test("結尾的反斜線不會把收尾的引號跳脫掉", () => {
    expect(toPug(`<div title="a${B}" lang="en"></div>`)).toBe(
      `div(title="a${B}${B}", lang="en")`
    );
  });

  test("同時有單引號與雙引號：跳脫包字串的那一種", () => {
    const html = `<div title=a"b'c></div>`;
    expect(toPug(html)).toBe(`div(title='a"b${B}'c')`);
    expect(render(html).out).toBe(`<div title="a&quot;b'c"></div>`);
  });

  test("單獨的 CR、行分隔字元在引號字串裡寫成跳脫", () => {
    expect(toPug(`<div title="a${CR}b"></div>`)).toBe(`div(title="a${B}rb")`);
    expect(toPug(`<div title="a${LINE_SEPARATOR}b"></div>`)).toBe(
      `div(title="a${B}u2028b")`
    );
  });

  // 看不見、或看起來跟一般空白一樣的字元原樣寫進 Pug 讀不出來（解碼 &nbsp; 之類的 entity 後
  // 很常見），寫成 \uXXXX；render 結果不變（#72）
  test.each([
    ["NBSP（entity）", `a&nbsp;b`, `a${B}u00a0b`],
    ["NBSP（原字）", `a${NBSP}b`, `a${B}u00a0b`],
    ["Tab", `a&#9;b`, `a${B}tb`],
    ["C0 控制字元", `a&#1;b`, `a${B}u0001b`],
    ["DEL", `a&#x7F;b`, `a${B}u007fb`],
    ["C1 控制字元", `a${String.fromCharCode(0x85)}b`, `a${B}u0085b`],
    ["soft hyphen", `a&shy;b`, `a${B}u00adb`],
    ["thin space", `a&#x2009;b`, `a${B}u2009b`],
    ["零寬空白", `a&#x200B;b`, `a${B}u200bb`],
    ["LRM", `a&#x200E;b`, `a${B}u200eb`],
    ["雙向文字覆寫", `a&#x202E;b`, `a${B}u202eb`],
    ["雙向文字隔離", `a&#x2066;b`, `a${B}u2066b`],
    ["word joiner", `a&#x2060;b`, `a${B}u2060b`],
    ["BOM", `a&#xFEFF;b`, `a${B}ufeffb`],
    ["Ogham space mark", `a&#x1680;b`, `a${B}u1680b`],
    ["已棄用的格式字元", `a&#x206A;b`, `a${B}u206ab`],
    ["interlinear annotation", `a&#xFFF9;b`, `a${B}ufff9b`],
  ])("%s寫成跳脫", (_, value, expected) => {
    expect(toPug(`<div title="${value}"></div>`)).toBe(
      `div(title="${expected}")`
    );
  });

  test("多行值（模板字串）裡也寫成跳脫", () => {
    expect(toPug(`<div title="a&#10;b&nbsp;c"></div>`)).toBe(
      "div(title=`a\nb" + B + "u00a0c`)"
    );
  });

  test.each([
    // emoji 組合與波斯文、印度文字要用 ZWJ / ZWNJ，跳脫反而難讀
    [
      "ZWJ 組成的 emoji",
      ["👨", "👩", "👧"].join(String.fromCharCode(0x200d)),
    ],
    ["ZWNJ", `a${String.fromCharCode(0x200c)}b`],
    ["全形空白", `中文${String.fromCharCode(0x3000)}字`],
    ["一般空白與中文", "中文 字"],
  ])("%s不跳脫", (_, value) => {
    expect(toPug(`<div title="${value}"></div>`)).toBe(
      `div(title="${value}")`
    );
  });

  test("標籤名稱裡看不見的字元也寫成跳脫", () => {
    const x = `x${String.fromCharCode(1)}y`;
    expect(toPug(`<${x}>a</${x}>`)).toBe(`#{"x${B}u0001y"} a`);
  });

  test.each([
    ["雙向文字覆寫", 0x202e],
    ["零寬空白", 0x200b],
    ["NBSP", 0xa0],
  ])("屬性名稱裡有%s時不輸出（名稱沒辦法跳脫）", (_, code) => {
    const name = `a${String.fromCharCode(code)}b`;
    expect(toPug(`<div ${name}="1" c="2"></div>`)).toBe(`div(c="2")`);
  });

  test("不跳脫屬性時，值裡的雙引號不會把屬性提早結束", () => {
    const { source, out } = render(
      `<div title='x" onmouseover="flag()'></div>`,
      { unescapedAttributes: true }
    );
    expect(source).toBe(
      `div(title!="x&quot; onmouseover=&quot;flag()")`
    );
    expect(out).toBe(`<div title="x&quot; onmouseover=&quot;flag()"></div>`);
  });
});

describe("屬性名稱", () => {
  const FRAMEWORK_HTML = `<a href="x" @click.prevent="go" :href="url" #default="{ item }" (click)="go()" [(ngModel)]="v" *ngIf="ok" [style.width.%]="w" ?disabled="d" .prop="p" on:click|once="h" v-slot:[name]="x" data-名稱="值">t</a>`;

  test("用逗號分隔時，常見框架與非英文的名稱照寫、不加引號", () => {
    expect(toPug(FRAMEWORK_HTML)).toBe(
      `a(href="x", @click.prevent="go", :href="url", #default="{ item }", (click)="go()", [(ngModel)]="v", *ngIf="ok", [style.width.%]="w", ?disabled="d", .prop="p", on:click|once="h", v-slot:[name]="x", data-名稱="值") t`
    );
    expect(render(FRAMEWORK_HTML).out).toBe(FRAMEWORK_HTML);
  });

  test("不用逗號時，運算符號開頭的名稱加引號，其他照寫", () => {
    expect(toPug(FRAMEWORK_HTML, { attrComma: false })).toBe(
      `a(href="x" @click.prevent="go" :href="url" #default="{ item }" '(click)'="go()" '[(ngModel)]'="v" '*ngIf'="ok" '[style.width.%]'="w" '?disabled'="d" '.prop'="p" on:click|once="h" v-slot:[name]="x" data-名稱="值") t`
    );
    expect(render(FRAMEWORK_HTML, { attrComma: false }).out).toBe(
      FRAMEWORK_HTML
    );
  });

  test.each([
    ["驚嘆號", `a!b`],
    ["逗號", `a,b`],
    ["加號", `a+b`],
    ["分號", `a;b`],
    ["沒有成對的左括號", `a(b`],
    ["沒有成對的右括號", `a)b`],
    ["順序不對的括號", `a)(b`],
    ["種類不對的括號", `a(]b`],
    ["反引號", "a`b"],
  ])("名稱含%s：加引號，照字面當名稱", (_, name) => {
    const html = `<div ${name}="1" lang="en">t</div>`;
    for (const options of [{}, { attrComma: false }]) {
      const { source, out, called } = render(html, options);
      expect(source).toContain(`'${name}'="1"`);
      expect(out).toBe(html);
      expect(called).toBe(0);
    }
  });

  test("名稱含單引號：用雙引號包", () => {
    const html = `<div a'b="1" lang="en">t</div>`;
    expect(toPug(html)).toBe(`div("a'b"="1", lang="en") t`);
    expect(render(html).out).toBe(html);
  });

  test.each([
    ["反斜線", `a${B}b`],
    ["雙引號", `a"b`],
    ["兩種引號", `a"b'c`],
    ["不換行空白", `a${NBSP}b`],
    ["行分隔字元", `a${LINE_SEPARATOR}b`],
  ])("名稱含%s：引號也包不住，不輸出", (_, name) => {
    for (const options of [{}, { attrComma: false }]) {
      expect(toPug(`<div ${name}="1" lang="en">t</div>`, options)).toBe(
        `div(lang="en") t`
      );
    }
  });

  test("名稱帶雙引號、沒有值：不輸出（Pug 會把沒有值的屬性名稱原樣放進它產生的程式）", () => {
    for (const options of [{}, { attrComma: false }]) {
      expect(toPug(`<div x"+flag()+" lang="en">t</div>`, options)).toBe(
        `div(lang="en") t`
      );
    }
  });

  test.each([
    ["空白", `x onmouseover`],
    ["等號", `a=b`],
    ["斜線", `flag()/onmouseover`],
    ["大於", `a>b`],
    ["空字串", ``],
  ])("沒有名稱、只有值，值帶%s：不當成名稱輸出", (_, value) => {
    const { source, called } = render(
      `<div ='${value}' lang="en">t</div>`
    );
    expect(source).toBe(`div(lang="en") t`);
    expect(called).toBe(0);
  });

  test("同名的屬性只留第一個", () => {
    expect(render(`<div a="1" a="2">t</div>`).out).toBe(`<div a="1">t</div>`);
    expect(toPug(`<div id="a" id="b.c">t</div>`)).toBe(`#a t`);
    expect(render(`<script src="a" src="b"></script>`).out).toBe(
      `<script src="a"></script>`
    );
  });

  test("斜線會結束屬性名稱：帶值的屬性被 parser 切成名稱帶斜線時也不輸出", () => {
    // 瀏覽器把這段讀成一個屬性（名稱 `='x'`），不會有事件屬性；
    // 名稱照寫的話，Pug 輸出的 HTML 會被瀏覽器從斜線切開，多出 onmouseover
    const { source, called } = render(
      `<div ='x'="flag()/onmouseover" lang="en">t</div>`
    );
    expect(source).not.toContain("onmouseover");
    expect(called).toBe(0);
  });

  test("只有英文字母不分大小寫：其他文字的大小寫不算同名", () => {
    const kelvin = String.fromCharCode(0x212a); // 小寫是 k，但不是英文字母
    expect(toPug(`<div ${kelvin}="1" k="2">t</div>`)).toBe(
      `div(${kelvin}="1", k="2") t`
    );
  });

  test("HTML 的屬性名稱不分大小寫：大小寫不同也算同名，留第一個", () => {
    expect(toPug(`<div ID="first" id="second">t</div>`)).toBe(
      `div(ID="first") t`
    );
    expect(toPug(`<p CLASS="first" class="second">t</p>`)).toBe(
      `p(CLASS="first") t`
    );
  });

  test("vue 的屬性名稱分大小寫：大小寫不同的都留著", () => {
    expect(
      toPug(`<my-el :fooBar="a" :foobar="b"></my-el>`, { parser: "vue" })
    ).toBe(`my-el(:fooBar="a", :foobar="b")`);
  });

  test("屬性很多時去重不會慢到卡住", () => {
    const attrs = Array.from({ length: 80000 }, (_, i) => `a${i}="1"`);
    const started = Date.now();
    toPug(`<div ${attrs.join(" ")}></div>`);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe("id、class 的簡寫", () => {
  test.each([
    ["括號", `x(onclick=alert(1))`],
    ["點", `a.b`],
    ["空白", `a b`],
    ["井號", `a#b`],
    ["非英文", `標題`],
  ])("id 含%s：寫成一般屬性", (_, id) => {
    expect(toPug(`<div id="${id}"></div>`)).toBe(`div(id="${id}")`);
  });

  test("單純的 id 照舊用簡寫", () => {
    expect(toPug(`<div id="main-1"></div>`)).toBe(`#main-1`);
  });

  test.each([
    ["括號", `a(b=alert(1))`],
    ["冒號與斜線", `ok md:flex w-1/2`],
    ["連續的空白", `a  b`],
    ["數字開頭", `ok 2col`],
    ["三個連字號開頭", `---a`],
    ["點", `a.b`],
  ])("class 含%s：整個寫成一般屬性", (_, className) => {
    expect(toPug(`<p class="${className}"></p>`)).toBe(
      `p(class="${className}")`
    );
  });

  test("單純的 class 照舊用簡寫", () => {
    expect(toPug(`<p class="a b-c --d"></p>`)).toBe(`p.a.b-c.--d`);
  });
});

describe("標籤名稱", () => {
  test.each([
    ["括號", `div(title=alert(1))`],
    ["點", `my.tag`],
    ["結尾是連字號", `my-`],
    ["結尾是冒號", `svg:`],
    ...[
      "if", "unless", "else", "each", "for", "while", "case", "when", "default",
      "extend", "extends", "include", "mixin", "block", "append", "prepend", "yield",
    ].map((name): [string, string] => [`Pug 的關鍵字 ${name}`, name]),
    ["關鍵字接連字號", `each-item`],
    ["doctype 開頭", `doctypex`],
  ])("%s：名稱放進字串", (_, name) => {
    const html = `<${name}>x</${name}>`;
    expect(toPug(html)).toBe(`#{"${name}"} x`);
    expect(render(html).out).toBe(html);
  });

  test.each([
    ["自訂元素", `my-el`],
    ["帶命名空間", `svg:rect`],
    ["關鍵字開頭的一般標籤", `form`],
    ["關鍵字開頭的一般標籤", `footer`],
    ["關鍵字開頭的一般標籤", `blockquote`],
    ["關鍵字開頭的一般標籤", `iframe`],
  ])("%s：照寫", (_, name) => {
    const html = `<${name}>x</${name}>`;
    expect(toPug(html)).toBe(`${name} x`);
    expect(render(html).out).toBe(html);
  });
});

describe("文字、註解、script、style 裡的 CR", () => {
  test("單獨的 CR 當成換行，後面的字還是文字", () => {
    expect(render(`<p>hello${CR}- flag()</p>`)).toMatchObject({
      out: `<p>hello\n- flag()</p>`,
      called: 0,
    });
  });

  test("CRLF 的結果跟 LF 一樣", () => {
    const html = `<div>\n  <p>a</p>\n  <!-- c\n  d -->\n  <script>\n    var a = 1;\n  </script>\n</div>`;
    expect(toPug(html.split("\n").join(CR + "\n"))).toBe(toPug(html));
  });
});
