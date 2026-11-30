/** Drawing routines shared by several templates. */
import type { LoadedLayer } from "../assets";
import { FONT, canvasMeasurer, drawLine, drawTextBlock, type Box, type Ctx } from "../draw";
import { fitText, layoutText, type LayoutMetrics, type TextBlock } from "../text/layout";
import { parseOracleText, type Paragraph } from "../text/rulesText";
import type { RenderCard } from "../types";

/** Rules-text spacing as the templates' type layers define it (multiples of the font size). */
export const RULES_METRICS: LayoutMetrics = {
  leading: 1,
  paragraphGap: 0.265,
  flavorGap: 0.62,
  ascent: 0.7,
  descent: 0.22,
};

export interface RulesBoxOptions {
  maxSize: number;
  minSize: number;
  color?: string;
  /** Centre short single-paragraph text horizontally, as printed cards do. */
  centerShort?: boolean;
  /** Regions the text must stay out of (the P/T box, a flip-side P/T, ...). */
  avoid?: Box[];
  /** Divider graphic and the y of its ink centre in the template, drawn between rules and flavour. */
  divider?: { layer: LoadedLayer; centerY: number };
  /** Pin the text to the top of the box instead of centring it vertically. */
  alignTop?: boolean;
}

/**
 * Fits paragraphs into a box: shrinks until they fit, centres them vertically,
 * and nudges them up clear of any `avoid` region. Returns the drawn block.
 */
export function drawRulesBox(
  ctx: Ctx,
  paragraphs: Paragraph[],
  box: Box,
  options: RulesBoxOptions,
): TextBlock | null {
  if (!paragraphs.length) return null;
  const metrics = RULES_METRICS;

  const place = (block: TextBlock) => {
    let y = options.alignTop ? box.y : box.y + (box.h - block.height) / 2;
    for (const region of options.avoid ?? []) {
      let overlap = 0;
      for (const line of block.lines) {
        const bottom = y + line.baseline + metrics.descent * block.size;
        if (box.x + line.width > region.x && bottom > region.y) overlap = Math.max(overlap, bottom - region.y);
      }
      y -= overlap;
    }
    return y;
  };

  const block = fitText(
    paragraphs,
    {
      width: box.w,
      height: box.h,
      maxSize: options.maxSize,
      minSize: options.minSize,
      accept: (candidate) => place(candidate) >= box.y - 1,
    },
    canvasMeasurer(ctx),
    metrics,
  );
  const y = place(block);
  const length = paragraphs.reduce(
    (n, p) => n + p.inlines.reduce((m, i) => m + (i.kind === "text" ? i.text.length : 2), 0),
    0,
  );
  const center = !!options.centerShort && paragraphs.length === 1 && block.lines.length <= 2 && length <= 70;
  drawTextBlock(ctx, block, box.x, y, box.w, { color: options.color ?? "#000", center });

  if (block.dividerY !== null && options.divider) {
    const { layer, centerY } = options.divider;
    ctx.drawImage(layer.image, layer.x, layer.y + (y + block.dividerY - centerY), layer.w, layer.h);
  }
  return block;
}

/**
 * Draws one line of rules-style text (symbols included) and returns its width.
 * `align` positions it relative to x.
 */
export function drawInlineText(
  ctx: Ctx,
  text: string,
  x: number,
  baseline: number,
  size: number,
  color: string,
  align: "left" | "right" | "center" = "left",
  maxWidth?: number,
): number {
  const paragraphs = parseOracleText(text).slice(0, 1);
  if (!paragraphs.length) return 0;
  const measurer = canvasMeasurer(ctx);
  let block = layoutText(paragraphs, Infinity, size, measurer, RULES_METRICS);
  let width = block.lines[0]?.width ?? 0;
  if (maxWidth && width > maxWidth) {
    block = layoutText(paragraphs, Infinity, (size * maxWidth) / width, measurer, RULES_METRICS);
    width = block.lines[0]?.width ?? 0;
  }
  const left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
  drawTextBlock(ctx, block, left, baseline - block.lines[0].baseline, width, { color });
  return width;
}

export interface LegalLayout {
  x: number;
  topBaseline: number;
  bottomBaseline: number;
  /** Size of the collector text; the artist line scales from it. */
  size: number;
}

/** Collector number, set code, language and artist credit in the bottom-left corner. */
export function drawCollectorInfo(ctx: Ctx, card: RenderCard, layout: LegalLayout) {
  const k = layout.size / 69;
  const rarity = (card.rarity[0] ?? "c").toUpperCase();
  const number = /^\d+$/.test(card.collectorNumber) ? card.collectorNumber.padStart(3, "0") : card.collectorNumber;
  const gotham = { family: FONT.collector, size: layout.size, color: "#fff" };
  if (number) {
    drawLine(ctx, `${number} ${rarity}`, layout.x, layout.topBaseline, { ...gotham, tracking: 0.1 });
  }
  let pen = layout.x;
  if (card.set) {
    pen += drawLine(ctx, `${card.set} • ${card.lang}`, pen, layout.bottomBaseline, { ...gotham, tracking: 0.03 });
    pen += 34 * k;
  }
  if (card.artist) {
    pen += drawLine(ctx, "a", pen, layout.bottomBaseline, { family: FONT.symbols, size: 84 * k, color: "#fff" });
    pen += 14 * k;
    drawLine(ctx, card.artist, pen, layout.bottomBaseline, { family: FONT.smallCaps, size: 77 * k, color: "#fff" });
  }
}

/** Icon glyphs in the "mana" icon font for the transform symbols that are not exported as images. */
export const TRANSFORM_GLYPHS: Record<string, { front: string; back: string }> = {
  sunmoondfc: { front: "", back: "" },
  mooneldrazidfc: { front: "", back: "" },
  originpwdfc: { front: "", back: "" },
  compasslanddfc: { front: "", back: "" },
};

/** Draws a glyph centred in a box, using its real ink bounds rather than the font's line box. */
export function drawCenteredGlyph(ctx: Ctx, glyph: string, family: string, size: number, box: Box, color: string) {
  ctx.font = `${size}px ${family}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(glyph);
  const inkWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const inkHeight = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  ctx.fillStyle = color;
  ctx.fillText(
    glyph,
    box.x + (box.w - inkWidth) / 2 + m.actualBoundingBoxLeft,
    box.y + (box.h - inkHeight) / 2 + m.actualBoundingBoxAscent,
  );
}
