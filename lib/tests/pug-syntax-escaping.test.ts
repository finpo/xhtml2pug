import { convert } from "../main";

/**
 * HTML 裡的字（屬性值、屬性名稱、id、class、標籤名稱）寫進 Pug 之後只能是資料：
 * Pug 的屬性值是 JS 運算式，名稱、簡寫的位置也有自己的語法，原樣搬過去的話，
 * 內容會變樣（反斜線被 JS 吃掉），或變成 Pug 編譯時執行的程式。
 */
const toPug = (html: string, options = {}) =>
  convert(html, { bodyLess: true, ...options }).trimEnd();

/** 取出第一個屬性值的寫法（JS 字串），照 JS 的規則求值，看得到的字要跟 HTML 裡的一模一樣 */
const evalFirstAttrValue = (pug: string) => {
  const literal = /^[^(]*\([^=]+!?=([\s\S]*)\)$/.exec(pug)?.[1];
  if (literal === undefined) throw new Error(`找不到屬性值：${pug}`);
  return new Function(`return (${literal});`)() as unknown;
};

describe("屬性值寫成 JS 字串時要跳脫", () => {
  test("結尾的反斜線不會把收尾的引號跳脫掉", () => {
    expect(toPug(`<div title="a\\" lang="en"></div>`)).toBe(
      `div(title="a\\\\", lang="en")`
    );
  });

  test.each([
    ["反斜線加字母", `a\\nb\\tc`],
    ["結尾的反斜線", `a\\`],
    ["連續的反斜線", `a\\\\b`],
    ["只有雙引號", `say "hi"`],
    ["只有單引號", `it's`],
    ["模板字串的符號", "a${1+1}b`c"],
  ])("%s：求值之後一字不差", (_, value) => {
    const pug = toPug(`<div title='${value.replace(/'/g, "&#39;")}'></div>`);
    expect(evalFirstAttrValue(pug)).toBe(value.replace(/'/g, "&#39;"));
  });

  test("同時有單引號與雙引號", () => {
    // 不加引號的屬性值可以同時帶兩種引號
    const pug = toPug(`<div title=a"b'c></div>`);
    expect(pug).toBe(`div(title='a"b\\'c')`);
    expect(evalFirstAttrValue(pug)).toBe(`a"b'c`);
  });

  test("有換行的值用模板字串，裡面的 ${、反引號、反斜線照字面", () => {
    const value = "line1\n${alert(1)} `x` \\n";
    const pug = toPug(`<div title="${value}"></div>`);
    expect(pug).toBe(
      "div(title=`line1\n\\${alert(1)} \\`x\\` \\\\n`)"
    );
    expect(evalFirstAttrValue(pug)).toBe(value);
  });

  test("unescapedAttributes 一樣跳脫", () => {
    expect(
      toPug(`<div title="a\\" lang="en"></div>`, { unescapedAttributes: true })
    ).toBe(`div(title!="a\\\\", lang!="en")`);
  });

  test("單引號模式（doubleQuotes: false）", () => {
    const pug = toPug(`<div title="it's \\ ok"></div>`, { doubleQuotes: false });
    expect(pug).toBe(`div(title='it\\'s \\\\ ok')`);
    expect(evalFirstAttrValue(pug)).toBe(`it's \\ ok`);
  });
});

describe("屬性名稱不能帶進 Pug 的語法", () => {
  test.each([
    ["雙引號", `<div a"b="1" lang="en"></div>`],
    ["單引號", `<div a'b="1" lang="en"></div>`],
    ["反引號", "<div a`b=\"1\" lang=\"en\"></div>"],
    ["反斜線", `<div a\\b="1" lang="en"></div>`],
    ["逗號", `<div a,b="1" lang="en"></div>`],
    ["驚嘆號", `<div a!b="1" lang="en"></div>`],
    ["沒有成對的括號", `<div a(b="1" lang="en"></div>`],
    ["沒有成對的右括號", `<div a)b="1" lang="en"></div>`],
  ])("名稱含%s的屬性不輸出", (_, html) => {
    expect(toPug(html)).toBe(`div(lang="en")`);
  });

  test("值以反斜線結尾、後面接名稱帶引號的屬性，不會變成程式", () => {
    const pug = toPug(`<div title="a\\" x"+alert(1)+"=""></div>`);
    expect(pug).toBe(`div(title="a\\\\")`);
  });

  test.each([
    [`<a @click.prevent="go" :href="url" #default="{ item }"></a>`],
    [`<a v-on:click="go" v-slot:[name]="x" data-名稱="值"></a>`],
    [`<a (click)="go()" [(ngModel)]="v" *ngIf="ok" [class.active]="on"></a>`],
  ])("常見框架與非英文的名稱照舊輸出：%s", (html) => {
    const names = Array.from(html.matchAll(/\s([^\s=]+)=/g), (m) => m[1]);
    const pug = toPug(html);
    for (const name of names) expect(pug).toContain(`${name}=`);
  });
});

describe("id、class 的簡寫與標籤名稱", () => {
  test("id 不是單純的識別字就寫成一般屬性", () => {
    expect(toPug(`<div id="x(onclick=alert(1))"></div>`)).toBe(
      `div(id="x(onclick=alert(1))")`
    );
    expect(toPug(`<div id="a.b"></div>`)).toBe(`div(id="a.b")`);
    expect(toPug(`<div id="a b"></div>`)).toBe(`div(id="a b")`);
  });

  test("單純的 id 照舊用簡寫", () => {
    expect(toPug(`<div id="main-1"></div>`)).toBe(`#main-1`);
  });

  test("class 有任何一個不是單純的識別字，就整個寫成一般屬性", () => {
    expect(toPug(`<p class="a(b=alert(1))"></p>`)).toBe(
      `p(class="a(b=alert(1))")`
    );
    expect(toPug(`<p class="ok md:flex w-1/2"></p>`)).toBe(
      `p(class="ok md:flex w-1/2")`
    );
    expect(toPug(`<p class="a  b"></p>`)).toBe(`p(class="a  b")`);
  });

  test("單純的 class 照舊用簡寫", () => {
    expect(toPug(`<p class="a b-c"></p>`)).toBe(`p.a.b-c`);
  });

  test("標籤名稱帶 Pug 語法時，改用字串寫標籤名稱", () => {
    expect(
      toPug(`<div(title=alert(1))>x</div(title=alert(1))>`)
    ).toBe(`#{"div(title=alert(1))"} x`);
  });

  test("一般與自訂元素的標籤名稱照舊", () => {
    expect(toPug(`<my-el>x</my-el>`)).toBe(`my-el x`);
    expect(toPug(`<svg:rect>x</svg:rect>`)).toBe(`svg:rect x`);
  });
});
