// lib/html/convert-ast.ts 直接匯入這兩個檔案，不經過 hyntax 的進入點（#70）
declare module "hyntax/lib/tokenize.js" {
  import { tokenize } from "hyntax";

  export default tokenize;
}

declare module "hyntax/lib/construct-tree.js" {
  import { constructTree } from "hyntax";

  export default constructTree;
}
