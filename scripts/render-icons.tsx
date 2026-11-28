// Renders a contact sheet of icons to a PNG so they can be reviewed visually.
// Usage: npx tsx scripts/render-icons.tsx <out.png> [name1,name2,...] [--big 96] [--light]
// Each cell shows the icon large, plus at 24px and 18px (real UI sizes) on the site's dark panel colour.
import { writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Resvg } from "@resvg/resvg-js";
import { ICONS, type IconName } from "../src/components/Icon";

const args = process.argv.slice(2);
const out = args[0];
if (!out) {
  console.error("usage: npx tsx scripts/render-icons.tsx <out.png> [names] [--big 96] [--light]");
  process.exit(1);
}
const flag = (f: string) => args.indexOf(f);
const big = flag("--big") >= 0 ? Number(args[flag("--big") + 1]) : 96;
const light = flag("--light") >= 0;
const namesArg = args[1] && !args[1].startsWith("--") ? args[1] : "";
const names = (namesArg ? namesArg.split(",") : Object.keys(ICONS)) as IconName[];

const fg = light ? "#1d1c1a" : "#f2f2f2";
const bg = light ? "#f4f4f2" : "#262522";
const page = light ? "#e4e3df" : "#1a1917";
const cellW = big + 70;
const cellH = big + 46;
const cols = Math.min(6, names.length);
const rows = Math.ceil(names.length / cols);

function iconSvg(name: IconName, size: number, x: number, y: number) {
  const C = ICONS[name];
  if (!C) return "";
  const markup = renderToStaticMarkup(createElement(C, { size, strokeWidth: 2 }));
  return markup.replace("<svg ", `<svg x="${x}" y="${y}" `).replace(/currentColor/g, fg);
}

let body = "";
names.forEach((name, i) => {
  const cx = (i % cols) * cellW + 8;
  const cy = Math.floor(i / cols) * cellH + 8;
  body += `<rect x="${cx}" y="${cy}" width="${cellW - 8}" height="${cellH - 8}" rx="10" fill="${bg}"/>`;
  body += iconSvg(name, big, cx + 8, cy + 8);
  body += iconSvg(name, 24, cx + big + 20, cy + 12);
  body += iconSvg(name, 18, cx + big + 23, cy + 46);
  body += `<text x="${cx + 8}" y="${cy + big + 28}" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${fg}">${name}</text>`;
});

const W = cols * cellW + 8;
const H = rows * cellH + 8;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${page}"/>${body}</svg>`;
const png = new Resvg(svg, { font: { loadSystemFonts: true }, fitTo: { mode: "width", value: W } }).render().asPng();
writeFileSync(out, png);
console.log(`wrote ${out} (${names.length} icons, ${W}x${H})`);
