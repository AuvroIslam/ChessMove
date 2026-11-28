// Screenshots pages of the running dev server with the locally installed Chrome (no browser download).
// Usage: node scripts/screenshot.mjs <outDir> [--sizes desktop,laptop,phone] [route ...]
//   e.g. node scripts/screenshot.mjs shots / /openings /openings/italian --sizes laptop,phone
// Saves <outDir>/<size>-<route>.png showing exactly what fits on screen (the viewport).
import { mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const SIZES = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 720 },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
};
const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => existsSync(p));

const args = process.argv.slice(2);
const outDir = args.shift();
if (!outDir || !CHROME) {
  console.error(!CHROME ? "No Chrome/Edge found" : "usage: node scripts/screenshot.mjs <outDir> [--sizes a,b] [routes...]");
  process.exit(1);
}
let sizes = ["desktop", "phone"];
const routes = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--sizes") sizes = args[++i].split(",");
  else routes.push(args[i]);
}
if (!routes.length) routes.push("/");
mkdirSync(outDir, { recursive: true });
const base = process.env.BASE_URL ?? "http://localhost:5173";

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
try {
  for (const size of sizes) {
    const page = await browser.newPage();
    await page.setViewport({ deviceScaleFactor: 1, ...SIZES[size] });
    for (const route of routes) {
      await page.goto(base + route, { waitUntil: "networkidle2", timeout: 30000 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1800)); // let the engine and fonts settle
      const name = `${size}-${route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "_") || "home"}.png`;
      await page.screenshot({ path: join(outDir, name) });
      const scroll = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      console.log(`${name}${scroll > 0 ? `  (page scrolls by ${scroll}px)` : ""}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
