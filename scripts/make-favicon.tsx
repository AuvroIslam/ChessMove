// Writes public/favicon.svg from the coach icon (the site logo), so the tab icon always matches the header.
// Run: npx tsx scripts/make-favicon.tsx
import React from "react";
import { writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { CoachIcon } from "../src/components/icons/coach";
void React;

const GREEN = "#739552"; // --board-dark: the logo square
const CREAM = "#ebecd0"; // --sheet: the knight
const inner = renderToStaticMarkup(<CoachIcon size={48} />)
  .replace(/^<svg[^>]*>/, "")
  .replace(/<\/svg>$/, "")
  .replace(/currentColor/g, CREAM);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" rx="10" fill="${GREEN}"/>
  <g transform="translate(3 3) scale(0.875)">${inner}</g>
</svg>
`;
writeFileSync(new URL("../public/favicon.svg", import.meta.url), svg);
console.log("wrote public/favicon.svg");
