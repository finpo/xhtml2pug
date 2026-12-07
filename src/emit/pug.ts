// Pug 輸出的走訪（REIMAGINED_ARCHITECTURE.md §2、§9、§10）。
//
// - 明確堆疊、每個節點走訪一次，不用遞迴（深層巢狀不會堆疊溢位，SEC-009）。
// - 依深度快取縮排字串；片段收集後一次 join。
// - 換行一律 LF，結尾一個 `\n`（AI_NATIVE_SPEC.md §3 PugSource）。
import type { NormalizedDocument, NormalizedNode } from "../ast.ts";
import type { EmitOptions } from "../options.ts";
import { emitRawTagHead, emitTagHead } from "./attrs.ts";
import {
  DOCTYPE_LINE,
  emitComment,
  emitInlineText,
  emitRawText,
  emitText,
} from "./text.ts";

interface Frame {
  readonly nodes: readonly NormalizedNode[];
  index: number;
  readonly level: number;
}

export function emitPug(doc: NormalizedDocument, options: EmitOptions): string {
  const out: string[] = [];
  const indents: string[] = [""];
  const indentOf = (level: number): string => {
    for (let i = indents.length; i <= level; i++)
      indents.push(options.symbol.repeat(i));
    return indents[level] as string;
  };
  const caseInsensitive = doc.attrNamesCaseInsensitive;

  const stack: Frame[] = [{ nodes: doc.children, index: 0, level: 0 }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1] as Frame;
    if (frame.index >= frame.nodes.length) {
      stack.pop();
      continue;
    }
    const node = frame.nodes[frame.index++] as NormalizedNode;
    const level = frame.level;
    const indent = indentOf(level);
    switch (node.kind) {
      case "doctype":
        out.push(indent + DOCTYPE_LINE);
        break;
      case "raw":
        emitRawText(
          node,
          indent + emitRawTagHead(node, options, caseInsensitive),
          indentOf(level + 1),
          options,
          out,
        );
        break;
      case "text":
        emitText(node, indent, options, out);
        break;
      case "comment":
        emitComment(node, indent, indentOf(level + 1), options, out);
        break;
      case "element": {
        const head = indent + emitTagHead(node, options, caseInsensitive);
        const first = node.children[0];
        if (first?.kind === "text" && first.sameLine) {
          out.push(head + emitInlineText(first, options));
          if (node.children.length > 1) {
            stack.push({
              nodes: node.children.slice(1),
              index: 0,
              level: level + 1,
            });
          }
        } else {
          out.push(head);
          if (node.children.length > 0) {
            stack.push({ nodes: node.children, index: 0, level: level + 1 });
          }
        }
        break;
      }
    }
  }
  return out.join("\n") + "\n";
}
