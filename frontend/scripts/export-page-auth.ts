/**
 * 导出页面权限注册表供后端 sync。
 * frontend> npm run export:auth
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serializePageAuthRegistry } from "../src/auth/registry";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, "../../backend/data/page_auth.json");

const payload = {
  generated_at: new Date().toISOString(),
  pages: serializePageAuthRegistry(),
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf-8");
console.log(`exported ${payload.pages.length} pages -> ${outPath}`);
