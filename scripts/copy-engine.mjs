// Copies the Stockfish "lite single-threaded" WASM build into public/engine so the
// browser can load it as a Web Worker. Runs automatically after `npm install`.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "stockfish", "bin");
const dest = join(root, "public", "engine");
const files = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"];

if (!existsSync(src)) {
  console.warn("[copy-engine] stockfish package not found, skipping");
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const f of files) {
  copyFileSync(join(src, f), join(dest, f));
}
console.log(`[copy-engine] copied ${files.length} engine files to public/engine`);
