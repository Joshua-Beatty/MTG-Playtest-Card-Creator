/**
 * One-time template export: PSD -> cropped WebP layers + manifest.json.
 *
 * Drives PhotoCraft's headless CLI (`photocraft-cli serve`). For each exported
 * piece it hides everything except that piece (in the state the spec asks for),
 * saves the flattened result, crops it to its ink and writes it at each output
 * scale. The output is what the browser renderer composites at runtime; the
 * PSD itself is never shipped.
 *
 * Usage:
 *   node scripts/export-template.mjs <template-id> <path-to.psd> [--only <as>[,<as>...]]
 *
 * What to export is described in scripts/template-specs.mjs.
 *
 * Environment:
 *   PHOTOCRAFT_CLI  path to photocraft-cli.exe (defaults to the standard install)
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, rm, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import { SPECS } from "./template-specs.mjs";

const CLI =
  process.env.PHOTOCRAFT_CLI ??
  "C:\\Program Files\\ArtCraft\\PhotoCraft\\photocraft-cli.exe";

/** DPI of the exported sets. `print` is the quality ceiling, `preview` is for on-screen thumbnails. */
const SCALES = { print: 800, preview: 300 };

/** Separator in layer paths; layer names themselves can contain "/". */
const SEP = " > ";

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

function startServer(readRoot, writeRoot) {
  const proc = spawn(
    CLI,
    ["serve", "--automation-read-root", readRoot, "--automation-write-root", writeRoot],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const pending = new Map();
  let next = 0;
  createInterface({ input: proc.stdout }).on("line", (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    const resolve = pending.get(msg.id);
    if (resolve) {
      pending.delete(msg.id);
      resolve(msg);
    }
  });
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      pending.set(id, (msg) =>
        msg.ok ? resolve(msg.result) : reject(new Error(`${method}: ${msg.error}`)),
      );
      proc.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    });
  const close = () =>
    new Promise((resolve) => {
      proc.once("exit", resolve);
      proc.stdin.end();
    });
  return { call, close };
}

/** Flattens the layer tree, giving every node its parent and its " > " path. */
function index(layers, parent = null, out = []) {
  for (const layer of layers) {
    const node = { ...layer, parent, path: parent ? parent.path + SEP + layer.name : layer.name };
    node.children = layer.children ? [] : undefined;
    out.push(node);
    if (parent) parent.children.push(node);
    if (layer.children) index(layer.children, node, out);
  }
  return out;
}

/** Bounding box of every pixel with any opacity, or null when the image is empty. */
async function inkBounds(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    let first = -1, last = -1;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3]) {
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first >= 0) {
      if (first < x0) x0 = first;
      if (last > x1) x1 = last;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

async function main() {
  const [templateId, psdArg, ...rest] = process.argv.slice(2);
  const spec = SPECS[templateId];
  if (!spec || !psdArg) {
    console.error(`usage: export-template.mjs <${Object.keys(SPECS).join("|")}> <file.psd> [--only <as>[,<as>...]]`);
    process.exit(1);
  }
  const only = rest[0] === "--only" ? new Set(rest[1].split(",")) : null;
  const psd = path.resolve(psdArg);
  const outDir = path.resolve("public", "templates", templateId);
  const tmp = path.join(os.tmpdir(), `template-export-${process.pid}`);
  await mkdir(tmp, { recursive: true });

  const pc = startServer(path.dirname(psd), tmp);
  try {
    const opened = await pc.call("doc.open", { path: psd, approveHighMemory: true });
    const doc = await pc.call("doc.inspect", {});
    const all = index(doc.layers);
    const roots = all.filter((l) => !l.parent);
    const { width, height } = opened;
    console.log(`opened ${path.basename(psd)}: ${width}x${height} @ ${doc.resolution} dpi, ${all.length} layers`);

    const find = (layerPath, within = null) => {
      const full = within ? within.path + SEP + layerPath : layerPath;
      const node = all.find((l) => l.path === full);
      if (!node) throw new Error(`layer not found: ${full}`);
      return node;
    };

    // Crop boxes are snapped to a grid on which every export scale lands on whole pixels.
    const grid = Object.values(SCALES).reduce((g, dpi) => {
      const step = doc.resolution / gcd(doc.resolution, dpi);
      return (g * step) / gcd(g, step);
    }, 1);

    // Visibility is tracked locally and only the differences are sent.
    const original = new Map(all.map((l) => [l.id, l.visible !== false]));
    const current = new Map(original);
    async function applyVisibility(desired) {
      for (const visible of [true, false]) {
        const layers = [...desired].filter(([id, v]) => v === visible && current.get(id) !== v).map(([id]) => id);
        if (layers.length) {
          await pc.call("engine.execute", { command: "layer.setProps", params: { layers, visible } });
          layers.forEach((id) => current.set(id, visible));
        }
      }
    }

    /** Visibility map showing only `target` (and what is inside it), with overrides applied. */
    function isolate(target, overrides) {
      const desired = new Map(original);
      for (let node = target; node; node = node.parent) {
        for (const sibling of node.parent ? node.parent.children : roots) desired.set(sibling.id, false);
        desired.set(node.id, true);
      }
      for (const [id, visible] of overrides) desired.set(id, visible);
      return desired;
    }

    // Expand the spec into one job per output file.
    const jobs = [];
    for (const item of spec.items) {
      if (only && !only.has(item.as)) continue;
      const target = find(item.path);
      const forced = [
        ...(item.on ?? []).map((p) => [find(p, target).id, true]),
        ...(item.off ?? []).map((p) => [find(p, target).id, false]),
      ];
      if (!item.variants) {
        jobs.push({ group: item.as, name: item.name ?? target.name, target, overrides: forced });
        continue;
      }
      // Variants are sibling layers of which exactly one is shown at a time.
      const candidates = item.variants === "*"
        ? target.children.filter((c) => c.kind !== "Group" && c.kind !== "Type")
        : item.variants.map((name) => find(name, target));
      for (const variant of candidates) {
        const overrides = candidates.map((c) => [c.id, c === variant]).concat(forced);
        jobs.push({ group: item.as, name: variant.name, target, overrides });
      }
    }

    // Merge into an existing manifest when re-exporting part of a template.
    let manifest = { id: templateId, width, height, dpi: doc.resolution, scales: SCALES, layers: {}, references: {} };
    if (only) {
      try {
        manifest = JSON.parse(await readFile(path.join(outDir, "manifest.json"), "utf8"));
      } catch {
        /* first run */
      }
    }

    for (const entry of spec.references ?? []) {
      // Either a path (keyed by its last segment) or [key, path] when names repeat.
      const [key, refPath] = Array.isArray(entry) ? entry : [slug(entry.split(SEP).pop()), entry];
      const layer = find(refPath);
      if (!layer.bounds) throw new Error(`reference has no bounds: ${refPath}`);
      const [x, y, w, h] = layer.bounds;
      const ref = { x, y, w, h };
      if (layer.text) ref.text = layer.text.text;
      manifest.references[key] = ref;
    }

    const full = path.join(tmp, "layer.png");
    for (const [i, job] of jobs.entries()) {
      await applyVisibility(isolate(job.target, job.overrides));
      await pc.call("doc.save", { path: full });
      const ink = await inkBounds(full);
      const file = `${job.group}/${slug(job.name)}.webp`;
      if (!ink) {
        console.warn(`[${i + 1}/${jobs.length}] ${file}: EMPTY, skipped`);
        continue;
      }
      const x0 = Math.max(0, Math.floor(ink.x0 / grid) * grid);
      const y0 = Math.max(0, Math.floor(ink.y0 / grid) * grid);
      const x1 = Math.min(width, Math.ceil(ink.x1 / grid) * grid);
      const y1 = Math.min(height, Math.ceil(ink.y1 / grid) * grid);
      const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      const cropped = await sharp(full)
        .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
        .png()
        .toBuffer();

      for (const [scaleName, dpi] of Object.entries(SCALES)) {
        const k = dpi / doc.resolution;
        const dest = path.join(outDir, scaleName, file);
        await mkdir(path.dirname(dest), { recursive: true });
        await sharp(cropped)
          .resize(Math.max(1, Math.round(box.w * k)), Math.max(1, Math.round(box.h * k)), { kernel: "lanczos3", fit: "fill" })
          .webp({ quality: 90, alphaQuality: 100, effort: 5 })
          .toFile(dest);
      }
      (manifest.layers[job.group] ??= {})[job.name] = { file, ...box };
      console.log(`[${i + 1}/${jobs.length}] ${file} ${box.w}x${box.h}`);
    }

    await mkdir(outDir, { recursive: true });
    await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    console.log(`wrote ${path.join(outDir, "manifest.json")}`);
  } finally {
    await pc.close();
    await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
