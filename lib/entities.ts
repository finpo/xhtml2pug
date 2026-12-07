import { decodeHTMLAttribute } from "entities";

// entities 6 遇到位數很多的數字參照會溢位丟 RangeError（#62），解碼前先縮短位數，值不變：
// 去掉前導零；剩下超過 8 位一定大於 0x10FFFF，照規範本來就解成 U+FFFD，直接換成 FFFD。
// 只動數字本身，後面接的字（; 或其他）不變，解碼的判斷因此相同。
//
// 不能只 catch 掉例外：entities 6 的 decode 共用一個模組層級的 decoder，throw 之後殘留的
// 內容會接在同一個 process 下一次解碼結果的前面（一次失敗的轉換會漏進下一次無關的轉換）。
// 所以屬性值一律經過這裡解碼，不要直接呼叫 decodeHTMLAttribute
const shortenNumericRefs = (value: string) =>
  value.replace(
    /&#(?:([xX])([0-9a-fA-F]+)|([0-9]+))/g,
    (
      _,
      x: string | undefined,
      hex: string | undefined,
      dec: string | undefined,
    ) => {
      const digits = (hex ?? dec ?? "").replace(/^0+(?=.)/, "");
      if (digits.length <= 8) return `&#${x ?? ""}${digits}`;
      return x ? `&#${x}FFFD` : "&#65533";
    },
  );

/** 照 HTML 屬性值的規則解碼 entity（被打斷的舊式 entity 不解碼，#56） */
export const decodeAttributeValue = (raw: string) =>
  decodeHTMLAttribute(shortenNumericRefs(raw));
