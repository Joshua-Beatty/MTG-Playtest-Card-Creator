/**
 * Sagas and classes: the card split down the middle, text in one half and
 * art in the other.
 *
 * vertical-mode.psd is an 800 DPI document (2176x2960). Its pinlines are an
 * uncoloured shape that this template tints, and its textbox is drawn for the
 * saga side; classes reuse it clipped to the right half.
 */
import {
  FONT,
  canvasMeasurer,
  drawBlended,
  drawCover,
  drawLayer,
  drawLine,
  drawManaCost,
  drawTextBlock,
  drawTinted,
  type Box,
} from "../draw";
import type { LoadedLayer } from "../assets";
import { drawExpansionSymbol } from "../expansionSymbol";
import { getFrameDetails, type FrameDetails } from "../frame";
import { layoutText, type TextBlock } from "../text/layout";
import { parseOracleText } from "../text/rulesText";
import { splitSymbols } from "../text/symbols";
import { RULES_METRICS, drawCollectorInfo, drawInlineText, drawRulesBox } from "./common";
import { DESIGN_800, type CardTemplate, type TemplateContext } from "./types";

const ASSETS = "vertical";

const NAME = { x: 263, baseline: 348, size: 105, stretch: 1.03 };
const MANA = { right: 1937, baseline: 340, size: 120, shadow: { dx: -2, dy: 7.7 } };
const TYPE = { x: 263, baseline: 2543, size: 88.5, stretch: 1.03 };
const LEGAL = { x: 218, topBaseline: 2735, bottomBaseline: 2785, size: 46 };
const TEXT = { maxSize: 92, minSize: 44, padX: 30, gap: 0.5, pad: 0.4 };
/** Stacked chapter icons sit this far apart, centre to centre. */
const CHAPTER_SPACING = 190;
/** A class level bar: its height, and where its cost and level label go within it. */
const STAGE = { height: 152, textBaseline: 106, costX: 30, levelRight: 818, size: 80 };

/** Pinline colours, by frame piece name. */
export const PINLINE_COLORS: Record<string, string> = {
  W: "#f6f6ef",
  U: "#0075be",
  B: "#272624",
  R: "#ef3827",
  G: "#007b43",
  Gold: "#f6d262",
  Land: "#ae9787",
  Artifact: "#e6ecf2",
  Colorless: "#e6ecf2",
};

/** Colours for a frame piece name; a pair such as "UR" becomes two colours to blend. */
export function pinlineColors(name: string): string[] {
  if (PINLINE_COLORS[name]) return [PINLINE_COLORS[name]];
  return [...name].map((c) => PINLINE_COLORS[c] ?? PINLINE_COLORS.Gold);
}

interface Chapter {
  /** Roman numerals this row covers; empty for text that belongs to no chapter. */
  numerals: string[];
  text: string;
}

/** Splits saga rules text into its reminder line and chapter rows. */
export function parseSaga(oracleText: string): { reminder: string; chapters: Chapter[] } {
  const lines = oracleText.split("\n").map((l) => l.trim()).filter(Boolean);
  const reminder = lines[0]?.startsWith("(") ? lines.shift()! : "";
  const chapters = lines.map((line) => {
    const match = /^((?:[IVX]+)(?:, [IVX]+)*) — (.*)$/.exec(line);
    return match ? { numerals: match[1].split(", "), text: match[2] } : { numerals: [], text: line };
  });
  return { reminder, chapters };
}

interface ClassLevel {
  /** Cost to reach this level; undefined for level one. */
  cost?: string;
  level: number;
  text: string;
}

/** Splits class rules text into its reminder line and levels. */
export function parseClass(oracleText: string): { reminder: string; levels: ClassLevel[] } {
  const lines = oracleText.split("\n").map((l) => l.trim()).filter(Boolean);
  const reminder = lines[0]?.startsWith("(") ? lines.shift()! : "";
  const levels: ClassLevel[] = [{ level: 1, text: "" }];
  for (const line of lines) {
    const match = /^(.+): Level (\d+)$/.exec(line);
    if (match) levels.push({ cost: match[1], level: Number(match[2]), text: "" });
    else {
      const current = levels[levels.length - 1];
      current.text += (current.text ? "\n" : "") + line;
    }
  }
  return { reminder, levels };
}

/** This template has one piece per colour; pairs and colourless map onto what exists. */
function pieceName(name: string): string {
  if (name === "Colorless") return "Artifact";
  return PINLINE_COLORS[name] ? name : "Gold";
}

async function render({ ctx, card, art, layer, manifest }: TemplateContext): Promise<void> {
  const isSaga = /\bSaga\b/.test(card.typeLine);
  const frame: FrameDetails = getFrameDetails(card);
  const { references: ref, width, height } = await manifest(ASSETS);
  const artBox = isSaga ? ref["art-frame-right"] : ref["art-frame-left"];
  const textSide = isSaga ? ref["art-frame-left"] : ref["art-frame-right"];
  // A two-colour card blends both textboxes; everything else uses one.
  const pair = frame.pinlines.length === 2 && !PINLINE_COLORS[frame.pinlines] ? [...frame.pinlines] : null;

  const pending = {
    background: layer(ASSETS, "background", pieceName(frame.background)),
    textbox: pair
      ? Promise.all(pair.map((c) => layer(ASSETS, "textbox", c)))
      : layer(ASSETS, "textbox", pieceName(frame.pinlines)).then((l) => [l]),
    pinlines: layer(ASSETS, "misc", "Pinlines"),
    border: layer(ASSETS, "misc", "Border"),
    twins: layer(ASSETS, "name-and-title-boxes", pieceName(frame.twins)),
    outline: layer(ASSETS, "misc", "Outline"),
    bannerTop: isSaga ? layer(ASSETS, "misc", "Banner Top") : null,
    banner: isSaga ? layer(ASSETS, "saga", "Banner") : null,
    stripe: isSaga ? layer(ASSETS, "saga", "Stripe") : null,
    divider: layer(ASSETS, isSaga ? "saga" : "class", "Divider"),
  };

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  if (art) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(artBox.x, artBox.y, artBox.w, artBox.h);
    ctx.clip();
    drawCover(ctx, art, artBox);
    ctx.restore();
  }
  drawLayer(ctx, await pending.background);
  if (pending.bannerTop) drawLayer(ctx, await pending.bannerTop);
  drawTextbox(await pending.textbox);
  drawTinted(ctx, await pending.pinlines, pinlineColors(frame.pinlines));
  drawLayer(ctx, await pending.border);
  drawLayer(ctx, await pending.twins);
  drawLayer(ctx, await pending.outline);
  if (pending.banner) drawLayer(ctx, await pending.banner);
  if (pending.stripe) drawLayer(ctx, await pending.stripe);

  const costWidth = drawManaCost(ctx, splitSymbols(card.manaCost), MANA.right, MANA.baseline, MANA.size, MANA.shadow);
  drawLine(ctx, card.name, NAME.x, NAME.baseline, {
    family: FONT.title,
    size: NAME.size,
    stretch: NAME.stretch,
    color: "#000",
    maxWidth: (costWidth ? MANA.right - costWidth - 34 : MANA.right - 20) - NAME.x,
  });
  const symbolLeft = await drawExpansionSymbol(ctx, card.set, card.rarity, ref["expansion-reference"]);
  drawLine(ctx, card.typeLine, TYPE.x, TYPE.baseline, {
    family: FONT.title,
    size: TYPE.size,
    stretch: TYPE.stretch,
    color: "#000",
    maxWidth: symbolLeft - 27 - TYPE.x,
  });

  if (isSaga) await drawSaga();
  else await drawClass();
  drawCollectorInfo(ctx, card, LEGAL);

  /** The textbox art is drawn for the saga side; a class shows it clipped to the other half. */
  function drawTextbox(layers: LoadedLayer[]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(textSide.x, textSide.y, textSide.w, textSide.h);
    ctx.clip();
    const shift = isSaga ? 0 : ref["art-frame-right"].x - ref["art-frame-left"].x;
    const moved = layers.map((l) => ({ ...l, x: l.x + shift }));
    if (!isSaga) {
      // Stretch slightly so the scroll's curled edge falls outside the clip.
      moved.forEach((l) => {
        l.x -= 60;
        l.w += 120;
      });
    }
    if (moved.length === 2) drawBlended(ctx, moved[0], moved[1]);
    else drawLayer(ctx, moved[0]);
    ctx.restore();
  }

  /** Lays rows out at one size and spaces them evenly down a box; null if they do not fit. */
  function arrange(
    texts: string[],
    box: Box,
    size: number,
    fixed: number[] = [],
  ): { size: number; rows: { block: TextBlock; top: number }[] } | null {
    const measurer = canvasMeasurer(ctx);
    const blocks = texts.map((t) => layoutText(parseOracleText(t), box.w, size, measurer, RULES_METRICS));
    const extra = fixed.reduce((a, b) => a + b, 0);
    const needed =
      blocks.reduce((h, b) => h + b.height, 0) + extra + (blocks.length - 1) * TEXT.gap * size + 2 * TEXT.pad * size;
    if (needed > box.h) return null;
    const slack = (box.h - needed) / blocks.length;
    let y = box.y + TEXT.pad * size;
    const rows = blocks.map((block, i) => {
      y += fixed[i] ?? 0;
      const top = y + slack / 2;
      y += block.height + slack + TEXT.gap * size;
      return { block, top };
    });
    return { size, rows };
  }

  function fitRows(texts: string[], box: Box, fixed: number[] = []) {
    for (let size = TEXT.maxSize; size >= TEXT.minSize; size -= 2) {
      const arranged = arrange(texts, box, size, fixed);
      if (arranged) return arranged;
    }
    return arrange(texts, box, TEXT.minSize * 0.75, fixed);
  }

  async function drawSaga() {
    const { reminder, chapters } = parseSaga(card.oracleText);
    const description = ref["saga-description-reference"];
    const divider = await pending.divider;
    if (reminder) {
      drawRulesBox(
        ctx,
        parseOracleText(reminder),
        { x: description.x + 28, y: description.y + 20, w: description.w - 56, h: description.h - 40 },
        { maxSize: 84, minSize: 40 },
      );
      drawLayer(ctx, divider);
    }
    if (!chapters.length) return;

    const area = ref["saga-textbox-reference"];
    const box = { x: ref["saga-text"].x, y: area.y, w: area.x + area.w - TEXT.padX - ref["saga-text"].x, h: area.h };
    const arranged = fitRows(chapters.map((c) => c.text), box);
    if (!arranged) return;
    const icons = await Promise.all(
      chapters.map((c) => Promise.all(c.numerals.map((n) => layer(ASSETS, "saga", n).catch(() => null)))),
    );
    arranged.rows.forEach(({ block, top }, i) => {
      drawTextBlock(ctx, block, box.x, top, box.w, { color: "#000" });
      const center = top + block.height / 2;
      const row = icons[i].filter((icon): icon is LoadedLayer => !!icon);
      row.forEach((icon, n) => {
        const offset = (n - (row.length - 1) / 2) * CHAPTER_SPACING;
        drawLayer(ctx, { ...icon, y: center + offset - icon.h / 2 });
      });
      // A divider between this row and the next.
      const next = arranged.rows[i + 1];
      if (next) {
        const between = (top + block.height + next.top) / 2;
        drawLayer(ctx, { ...divider, y: between - divider.h / 2 });
      }
    });
  }

  async function drawClass() {
    const { reminder, levels } = parseClass(card.oracleText);
    const area = ref["class-textbox-reference"];
    const reminderRef = ref["class-reminder-text"];
    const divider = await pending.divider;
    if (reminder) {
      drawRulesBox(
        ctx,
        parseOracleText(reminder),
        { x: reminderRef.x, y: textSide.y + 14, w: area.x + area.w - TEXT.padX - reminderRef.x, h: divider.y - textSide.y - 20 },
        { maxSize: 78, minSize: 40 },
      );
      drawLayer(ctx, divider);
    }

    const textX = ref["class-text"].x;
    const box = { x: textX, y: area.y, w: area.x + area.w - TEXT.padX - textX, h: area.h };
    // Every level after the first is preceded by a bar showing its cost.
    const arranged = fitRows(levels.map((l) => l.text), box, levels.map((_, i) => (i ? STAGE.height : 0)));
    if (!arranged) return;
    const stage = await layer(ASSETS, "class", "Stage");
    arranged.rows.forEach(({ block, top }, i) => {
      const level = levels[i];
      if (level.cost) {
        const gapAbove = i ? (arranged.rows[i - 1].top + arranged.rows[i - 1].block.height + top - STAGE.height) / 2 : top;
        const barY = Math.min(gapAbove, top - STAGE.height - 6);
        drawLayer(ctx, { ...stage, y: barY });
        drawInlineText(ctx, `${level.cost}:`, stage.x + STAGE.costX, barY + STAGE.textBaseline, STAGE.size, "#000");
        drawLine(ctx, `Level ${level.level}`, stage.x + STAGE.levelRight, barY + STAGE.textBaseline, {
          family: FONT.rules,
          size: STAGE.size,
          color: "#000",
          align: "right",
          bold: true,
        });
      }
      drawTextBlock(ctx, block, box.x, top, box.w, { color: "#000" });
    });
  }
}

/** Sagas and classes, single-faced and without power/toughness. */
export const verticalTemplate: CardTemplate = {
  ...DESIGN_800,
  id: "vertical",
  label: "Modern frame (HD)",
  faces: 1,
  supports: (card) =>
    (card.layout === "saga" || card.layout === "class") &&
    !card.card_faces?.length &&
    !card.power &&
    /\b(Saga|Class)\b/.test(card.type_line ?? ""),
  render,
};
