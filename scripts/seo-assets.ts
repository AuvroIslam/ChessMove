// Writes the search and sharing files in public/: sitemap.xml (every public page, from src/lib/seo.ts),
// the link-preview card og.png and the app icons. Run with `npm run seo` after adding lessons.
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { SITE_URL, TAGLINE, publicPaths } from "../src/lib/seo";

const pub = (f: string) => new URL(`../public/${f}`, import.meta.url);

// ---- sitemap ----------------------------------------------------------------
const today = new Date().toISOString().slice(0, 10);
const urls = publicPaths().map((p) => {
  const priority = p === "/" ? "1.0" : p.split("/").length === 2 ? "0.8" : "0.6";
  return `  <url><loc>${SITE_URL}${p}</loc><lastmod>${today}</lastmod><priority>${priority}</priority></url>`;
});
writeFileSync(pub("sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
console.log(`sitemap.xml: ${urls.length} pages`);

// ---- images -----------------------------------------------------------------
// the logo mark is the favicon's artwork (green tile, cream piece)
const favicon = readFileSync(pub("favicon.svg"), "utf8");
const markInner = favicon.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

function png(svg: string, width: number, file: string) {
  const out = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: true, defaultFontFamily: "Segoe UI" } }).render().asPng();
  writeFileSync(pub(file), out);
  console.log(`${file}: ${width}px`);
}

// app icons: the mark on a full square (phones round the corners themselves)
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#739552"/>${markInner.replace(/<rect[^>]*\/>/, "")}</svg>`;
png(icon, 180, "apple-touch-icon.png");
png(icon, 192, "icon-192.png");
png(icon, 512, "icon-512.png");

// /favicon.ico: search engines and old browsers ask for it by name. Google wants a multiple of
// 48px, so it is one 48px PNG in an ICO wrapper (the format allows PNG data inside).
{
  const data = new Resvg(icon, { fitTo: { mode: "width", value: 48 } }).render().asPng();
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(48, 6); // width
  head.writeUInt8(48, 7); // height
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(data.length, 14);
  head.writeUInt32LE(22, 18); // the image starts right after this header
  writeFileSync(pub("favicon.ico"), Buffer.concat([head, data]));
  console.log("favicon.ico: 48px");
}

// link preview card, 1200 x 630
const squares: string[] = [];
for (let r = 0; r < 8; r++)
  for (let c = 0; c < 8; c++) squares.push(`<rect x="${c * 56}" y="${r * 56}" width="56" height="56" fill="${(r + c) % 2 ? "#739552" : "#ebecd0"}"/>`);
const font = `font-family="Segoe UI, Arial, sans-serif"`;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#211f1c"/>
  <g transform="translate(736 91)">
    <g>${squares.join("")}</g>
    <rect width="448" height="448" fill="none" stroke="#403d38" stroke-width="2"/>
  </g>
  <rect x="736" y="0" width="120" height="630" fill="url(#fade)"/>
  <defs><linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#211f1c"/><stop offset="1" stop-color="#211f1c" stop-opacity="0"/></linearGradient></defs>
  <g transform="translate(80 120)"><svg width="96" height="96" viewBox="0 0 48 48">${markInner}</svg></g>
  <text x="80" y="300" ${font} font-size="92" font-weight="800" fill="#f1efe8" letter-spacing="-2">PeakChess</text>
  <text x="84" y="370" ${font} font-size="34" font-weight="700" fill="#81b64c">${TAGLINE}</text>
  <text x="84" y="440" ${font} font-size="28" fill="#a8a293">Ranked chess puzzles, one-on-one battles</text>
  <text x="84" y="480" ${font} font-size="28" fill="#a8a293">and lessons with an AI coach. Free.</text>
  <text x="84" y="565" ${font} font-size="26" font-weight="700" fill="#d9d5cb">peakchess.tech</text>
</svg>`;
png(og, 1200, "og.png");
