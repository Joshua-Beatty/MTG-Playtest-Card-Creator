/** Set symbols: Scryfall's monochrome SVG, tinted and outlined by rarity. */
import client from "../tools/client";
import type { Box, Ctx } from "./draw";

interface SymbolImage {
  image: HTMLImageElement;
  aspect: number;
}

const cache = new Map<string, Promise<SymbolImage | null>>();

async function fetchSymbol(setCode: string): Promise<SymbolImage | null> {
  // The set record names the icon to use; promo and token sets borrow their parent's.
  // Through the shared client, so it is rate limited with every other API request.
  const set = await client.get<{ icon_svg_uri?: string }>(`/sets/${encodeURIComponent(setCode.toLowerCase())}`);
  const iconUrl = set.data.icon_svg_uri;
  if (!iconUrl) return null;
  const response = await fetch(iconUrl);
  if (!response.ok) return null;

  // Give the SVG an explicit pixel size; without one some browsers rasterise it at 0x0.
  const doc = new DOMParser().parseFromString(await response.text(), "image/svg+xml");
  const svg = doc.documentElement;
  const viewBox = svg.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
  const vw = viewBox?.[2] || parseFloat(svg.getAttribute("width") ?? "") || 100;
  const vh = viewBox?.[3] || parseFloat(svg.getAttribute("height") ?? "") || 100;
  if (!viewBox) svg.setAttribute("viewBox", `0 0 ${vw} ${vh}`);
  const scale = 1024 / Math.max(vw, vh);
  svg.setAttribute("width", String(vw * scale));
  svg.setAttribute("height", String(vh * scale));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, aspect: vw / vh };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadSymbol(setCode: string): Promise<SymbolImage | null> {
  let entry = cache.get(setCode);
  if (!entry) {
    entry = fetchSymbol(setCode).catch(() => null);
    cache.set(setCode, entry);
  }
  return entry;
}

/** Gradient stops (edge, middle, edge) and outline colour for each rarity. */
const RARITY: Record<string, { stops: [string, string, string]; outline: string }> = {
  common: { stops: ["#000000", "#000000", "#000000"], outline: "#ffffff" },
  uncommon: { stops: ["#5a6a73", "#c4dbe6", "#5a6a73"], outline: "#000000" },
  rare: { stops: ["#8c723c", "#e6cd8c", "#8c723c"], outline: "#000000" },
  mythic: { stops: ["#b8320f", "#f79b1c", "#b8320f"], outline: "#000000" },
};

/**
 * Draws the set symbol inside `box`, scaled to the box height and aligned to
 * its right edge. Returns the left edge of what was drawn (so the type line
 * can stop short of it), or the box's right edge when there is no symbol.
 */
export async function drawExpansionSymbol(
  ctx: Ctx,
  setCode: string,
  rarity: string,
  box: Box,
): Promise<number> {
  const symbol = setCode ? await loadSymbol(setCode) : null;
  if (!symbol) return box.x + box.w;

  const style = RARITY[rarity] ?? RARITY.rare;
  const h = box.h;
  const w = Math.min(h * symbol.aspect, box.w * 2.2);
  const drawH = w / symbol.aspect;
  const x = box.x + box.w - w;
  const y = box.y + (box.h - drawH) / 2;
  const outline = Math.max(2, h * 0.035);
  const pad = Math.ceil(outline) + 2;

  // Work at the output resolution so the symbol stays sharp at any DPI.
  const transform = ctx.getTransform();
  const k = transform.a;
  const layer = document.createElement("canvas");
  layer.width = Math.ceil((w + pad * 2) * k);
  layer.height = Math.ceil((drawH + pad * 2) * k);
  const lctx = layer.getContext("2d")!;
  lctx.scale(k, k);

  const tinted = (fill: string | CanvasGradient) => {
    const c = document.createElement("canvas");
    c.width = layer.width;
    c.height = layer.height;
    const cctx = c.getContext("2d")!;
    cctx.scale(k, k);
    cctx.drawImage(symbol.image, pad, pad, w, drawH);
    cctx.globalCompositeOperation = "source-in";
    cctx.fillStyle = fill;
    cctx.fillRect(0, 0, w + pad * 2, drawH + pad * 2);
    return c;
  };

  // Outline: the silhouette stamped around a circle, then the filled symbol on top.
  const silhouette = tinted(style.outline);
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    lctx.drawImage(silhouette, Math.cos(angle) * outline, Math.sin(angle) * outline, w + pad * 2, drawH + pad * 2);
  }
  const gradient = lctx.createLinearGradient(pad, 0, pad + w, 0);
  gradient.addColorStop(0, style.stops[0]);
  gradient.addColorStop(0.5, style.stops[1]);
  gradient.addColorStop(1, style.stops[2]);
  lctx.drawImage(tinted(gradient), 0, 0, w + pad * 2, drawH + pad * 2);

  ctx.drawImage(layer, x - pad, y - pad, w + pad * 2, drawH + pad * 2);
  return x - outline;
}
