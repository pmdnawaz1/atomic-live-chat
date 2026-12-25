// Run from website/ with npm run brand. The README and favicon use this SVG directly.
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile("src/app/icon.svg", "utf8");
const background = svg.match(/<rect [^>]*fill="(#[\da-f]+)"[^>]*\/>/i);
if (!background) throw new Error("Expected a solid background rectangle in icon.svg");
const navy = background[1];
const mark = svg.replace(background[0], "");
const square = svg.replace(/ rx="\d+"/, "");
const mask = mark.replaceAll(/#([\da-f]{6})/gi, "#ffffff");

async function render(file, source, size, inset = 0, opaque = false) {
  const image = sharp(Buffer.from(source), { density: 1152 }).resize(size - inset * 2);
  if (inset) {
    image.extend({ top: inset, bottom: inset, left: inset, right: inset, background: "#0000" });
  }
  if (opaque) image.flatten({ background: navy });
  await image.png().toFile(file);
}

const app = "../app/assets";
await render(`${app}/icon.png`, square, 1024, 0, true);
await render(`${app}/logo.png`, svg, 256);
await render(`${app}/favicon.png`, svg, 64);
await render(`${app}/splash-icon.png`, mark, 1024);
// Keep the shield inside Android's central 66 dp of the 108 dp adaptive canvas.
await render(`${app}/android-icon-foreground.png`, mark, 1024, 144);
await render(`${app}/android-icon-monochrome.png`, mask, 1024, 144);
await render(`${app}/android-icon-background.png`, svg.replace(/<path[\s\S]*<\/svg>/, "</svg>"), 1024, 0, true);
await render(`${app}/notification-icon.png`, mask, 96);
await render("src/app/apple-icon.png", square, 180, 0, true);
await render("public/icon-192.png", svg, 192);
await render("public/icon-512.png", svg, 512);
await render("public/icon-maskable.png", square, 512, 32, true);
