import { fileURLToPath } from "node:url";
import path from "node:path";

/** 套件根目錄（package.json 所在） */
export const ROOT: string = fileURLToPath(new URL("../../", import.meta.url));

export const DATA_DIR: string = path.join(ROOT, "data");

export function fromRoot(...segments: string[]): string {
  return path.join(ROOT, ...segments);
}
