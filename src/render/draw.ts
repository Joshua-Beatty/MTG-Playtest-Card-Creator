/** Canvas drawing helpers shared by all templates. Coordinates are template design pixels. */
import type { LoadedLayer } from "./assets";
import type { Measurer, TextBlock } from "./text/layout";
import { symbolGlyphs } from "./text/symbols";

/** `letterSpacing` is in every current browser but not yet in this TypeScript version's DOM types. */
export type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FONT = {
  title: '"Beleren Proxy"',
  smallCaps: '"Beleren Small Caps"',
  collector: '"Gotham Medium"',
  rules: '"Plantin MT Pro"',
  symbols: '"Proxyglyph"',
  /** Andrew Gioia's "Mana" icon font, used for transform symbols. */
  icons: '"Mana Icons"',
};

const font = (family: string, size: number, style = "") => `${style} ${size}px ${family}`.trim();

export function drawLayer(ctx: Ctx, layer: LoadedLayer) {
  ctx.drawImage(layer.image, layer.x, layer.y, layer.w, layer.h);
}

/** An offscreen canvas matching a layer's footprint at the context's current output scale. */
function scratch(ctx: Ctx, layer: LoadedLayer) {
  const k = ctx.getTransform().a;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(layer.w * k));
  canvas.height = Math.max(1, Math.ceil(layer.h * k));
  const sctx = canvas.getContext("2d")!;
  sctx.scale(canvas.width / layer.w, canvas.height / layer.h);
  return { canvas, sctx };
}

/**
 * Draws `left` fading into `right` across the middle of the layer, the way
 * two-colour frames blend. Both layers must share the same bounds.
 */
export function drawBlended(ctx: Ctx, left: LoadedLayer, right: LoadedLayer) {
  const { canvas, sctx } = scratch(ctx, right);
  sctx.drawImage(right.image, 0, 0, right.w, right.h);
  const fade = sctx.createLinearGradient(right.w * 0.4, 0, right.w * 0.6, 0);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  sctx.globalCompositeOperation = "destination-in";
  sctx.fillStyle = fade;
  sctx.fillRect(0, 0, right.w, right.h);
  drawLayer(ctx, left);
  ctx.drawImage(canvas, right.x, right.y, right.w, right.h);
}

/**
 * Draws a black-with-highlights shape layer in the given colour (or a left-to-right
 * blend of two), keeping its highlights as shading.
 */
export function drawTinted(ctx: Ctx, layer: LoadedLayer, colors: string[]) {
  const { canvas, sctx } = scratch(ctx, layer);
  sctx.drawImage(layer.image, 0, 0, layer.w, layer.h);
  sctx.globalCompositeOperation = "source-in";
  if (colors.length > 1) {
    const blend = sctx.createLinearGradient(layer.w * 0.4, 0, layer.w * 0.6, 0);
    blend.addColorStop(0, colors[0]);
    blend.addColorStop(1, colors[1]);
    sctx.fillStyle = blend;
  } else {
    sctx.fillStyle = colors[0];
  }
  sctx.fillRect(0, 0, layer.w, layer.h);
  // Screen adds the original's light bevel edges and leaves the colour alone where it was black.
  sctx.globalCompositeOperation = "screen";
  sctx.drawImage(layer.image, 0, 0, layer.w, layer.h);
  sctx.globalCompositeOperation = "destination-in";
  sctx.drawImage(layer.image, 0, 0, layer.w, layer.h);
  ctx.drawImage(canvas, layer.x, layer.y, layer.w, layer.h);
}

/** Draws an image scaled to cover the box, centred, cropping whatever overflows. */
export function drawCover(ctx: Ctx, image: CanvasImageSource, box: Box) {
  const iw = (image as ImageBitmap).width;
  const ih = (image as ImageBitmap).height;
  const scale = Math.max(box.w / iw, box.h / ih);
  const sw = box.w / scale;
  const sh = box.h / scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (iw - sw) / 2, (ih - sh) / 2, sw, sh, box.x, box.y, box.w, box.h);
}

/** Width of a mana symbol at a given font size. */
export function symbolWidth(ctx: Ctx, symbol: string, size: number): number {
  const glyphs = symbolGlyphs(symbol);
  ctx.font = glyphs ? font(FONT.symbols, size) : font(FONT.rules, size);
  if (!glyphs) return ctx.measureText(symbol).width;
  return glyphs.reduce((w, g) => w + ctx.measureText(g.char).width, 0);
}

/** Draws a mana symbol with its left edge at x on the given baseline; returns its width. */
export function drawSymbol(ctx: Ctx, symbol: string, x: number, baseline: number, size: number): number {
  const glyphs = symbolGlyphs(symbol);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  if (!glyphs) {
    ctx.font = font(FONT.rules, size);
    ctx.fillStyle = "#000";
    ctx.fillText(symbol, x, baseline);
    return ctx.measureText(symbol).width;
  }
  ctx.font = font(FONT.symbols, size);
  let pen = x;
  for (const glyph of glyphs) {
    ctx.fillStyle = glyph.color;
    ctx.fillText(glyph.char, pen, baseline);
    pen += ctx.measureText(glyph.char).width;
  }
  return pen - x;
}

export interface LineOptions {
  family: string;
  size: number;
  color: string;
  /** Horizontal stretch, as the templates' type layers specify (1.03 = 3% wider). */
  stretch?: number;
  /** Extra letter spacing in em. */
  tracking?: number;
  align?: "left" | "center" | "right";
  /** Shrink the font until the text is no wider than this. */
  maxWidth?: number;
  bold?: boolean;
}

/** Draws one line of text and returns the width it occupied. */
export function drawLine(ctx: Ctx, text: string, x: number, baseline: number, options: LineOptions): number {
  const stretch = options.stretch ?? 1;
  let size = options.size;
  const measure = () => {
    ctx.font = font(options.family, size, options.bold ? "bold" : "");
    ctx.letterSpacing = `${(options.tracking ?? 0) * size}px`;
    return ctx.measureText(text).width * stretch;
  };
  let width = measure();
  if (options.maxWidth && width > options.maxWidth) {
    size *= options.maxWidth / width;
    width = measure();
  }
  ctx.save();
  ctx.translate(x, baseline);
  ctx.scale(stretch, 1);
  ctx.fillStyle = options.color;
  ctx.textAlign = options.align ?? "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, 0, 0);
  ctx.restore();
  ctx.letterSpacing = "0px";
  return width;
}

/** Canvas-backed text measurement for the rules-box layout engine. */
export function canvasMeasurer(ctx: Ctx): Measurer {
  const cache = new Map<string, number>();
  return {
    text(text, italic, size) {
      // Widths scale linearly with size, so measure once at a fixed size.
      const key = `${italic ? "i" : "r"}${text}`;
      let unit = cache.get(key);
      if (unit === undefined) {
        ctx.font = font(FONT.rules, 100, italic ? "italic" : "");
        unit = ctx.measureText(text).width / 100;
        cache.set(key, unit);
      }
      return unit * size;
    },
    symbol(symbol, size) {
      const key = `s${symbol}`;
      let unit = cache.get(key);
      if (unit === undefined) {
        unit = symbolWidth(ctx, symbol, 100) / 100;
        cache.set(key, unit);
      }
      return unit * size;
    },
  };
}

/** Draws a laid-out rules block with its top-left corner at (x, y). */
export function drawTextBlock(
  ctx: Ctx,
  block: TextBlock,
  x: number,
  y: number,
  width: number,
  options: { color: string; center?: boolean },
) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const line of block.lines) {
    const offset = options.center ? (width - line.width) / 2 : 0;
    for (const atom of line.atoms) {
      const ax = x + offset + atom.x;
      const ay = y + line.baseline;
      if (atom.kind === "symbol") {
        drawSymbol(ctx, atom.symbol, ax, ay, block.size);
      } else {
        ctx.font = font(FONT.rules, block.size, atom.italic ? "italic" : "");
        ctx.fillStyle = options.color;
        ctx.fillText(atom.text, ax, ay);
      }
    }
  }
}

/** Draws a right-aligned mana cost with a drop shadow under each symbol; returns its width. */
export function drawManaCost(
  ctx: Ctx,
  symbols: string[],
  right: number,
  baseline: number,
  size: number,
  shadow: { dx: number; dy: number },
): number {
  const widths = symbols.map((s) => symbolWidth(ctx, s, size));
  const total = widths.reduce((a, b) => a + b, 0);
  let pen = right - total;
  symbols.forEach((symbol, i) => {
    const glyphs = symbolGlyphs(symbol);
    if (glyphs) {
      // The shadow is the backing shape alone, offset down and to the left.
      ctx.font = font(FONT.symbols, size);
      ctx.fillStyle = "#000";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(glyphs[0].char, pen + shadow.dx, baseline + shadow.dy);
    }
    drawSymbol(ctx, symbol, pen, baseline, size);
    pen += widths[i];
  });
  return total;
}
