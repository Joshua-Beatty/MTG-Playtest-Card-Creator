/**
 * Renders cards with the HD renderer and saves each one beside its Scryfall
 * scan, for checking a template against the real thing.
 *
 * Needs the dev server running (`npm run dev`) and Chrome or Edge installed.
 *
 * Usage:
 *   node scripts/render-compare.mjs [--dpi 300] [--out dir] [--url http://localhost:5173] "Card Name" "Other Card|set" "Double-Faced Card|set|1" ...
 *
 * Each card is "name", "name|set" or "name|set|face" (face 1 is the back).
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const BROWSERS = [
  process.env.BROWSER_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const dpi = Number(option("dpi", 300));
const outDir = path.resolve(option("out", "render-compare"));
const baseUrl = option("url", "http://localhost:5173");
const cards = args.length ? args : ["Lightning Bolt"];

const executablePath = BROWSERS.find((p) => existsSync(p));
if (!executablePath) {
  console.error("No Chrome or Edge found; set BROWSER_PATH.");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true });
let failed = 0;
try {
  for (const entry of cards) {
    const [name, set, face] = entry.split("|");
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error(`  page error: ${e.message}`));
    const query = new URLSearchParams({ name, dpi: String(dpi) });
    if (set) query.set("set", set);
    if (face) query.set("face", face);
    await page.goto(`${baseUrl}/render-test.html?${query}`);
    await page.waitForFunction(() => window.__render?.done, { timeout: 60000 });
    const state = await page.evaluate(() => window.__render);
    const file = path.join(outDir, `${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}${face ? `-face${face}` : ""}.png`);
    if (state.error) {
      console.error(`${name}: ${state.error}`);
      failed++;
      await page.close();
      continue;
    }
    const dataUrl = await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"));
    const rendered = Buffer.from(dataUrl.split(",")[1], "base64");
    const { width, height } = await sharp(rendered).metadata();

    // Scan on the right, scaled to the same height.
    let scan = null;
    if (state.scan) {
      const response = await fetch(state.scan, {
        headers: { "User-Agent": "render-compare/1.0", Accept: "image/*" },
      });
      if (!response.ok) throw new Error(`scan download failed (${response.status}): ${state.scan}`);
      scan = await sharp(Buffer.from(await response.arrayBuffer()))
        .resize({ height, kernel: "lanczos3" })
        .flatten({ background: "#000" })
        .toBuffer();
    }
    const scanWidth = scan ? (await sharp(scan).metadata()).width : 0;
    const sheet = await sharp({
      create: { width: width + scanWidth + (scan ? 20 : 0), height, channels: 3, background: "#444" },
    })
      .composite([
        { input: rendered, left: 0, top: 0 },
        ...(scan ? [{ input: scan, left: width + 20, top: 0 }] : []),
      ])
      .png()
      .toBuffer();
    await writeFile(file, sheet);
    console.log(`${name}: ${file}`);
    await page.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
