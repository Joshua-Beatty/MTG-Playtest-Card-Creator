/**
 * The standard modern ("M15") frame and its double-faced relatives.
 *
 * Positions are design pixels (3264x4440 at 1200 DPI), derived from the
 * templates' own reference layers; the raw bounds are in each
 * public/templates/<set>/manifest.json. The double-faced PSDs are the same frame
 * moved up 8 pixels, so they borrow normal.psd's background, border, crown and
 * colour indicator and only bring the pieces that differ.
 */
import type { Card } from "scryfall-api";
import { FONT, drawCover, drawLayer, drawLine, drawManaCost, type Box } from "../draw";
import { drawExpansionSymbol } from "../expansionSymbol";
import { getFrameDetails } from "../frame";
import { parseFlavorText, parseOracleText } from "../text/rulesText";
import { splitSymbols, symbolGlyphs } from "../text/symbols";
import type { LoadedLayer } from "../assets";
import {
  TRANSFORM_GLYPHS,
  drawCenteredGlyph,
  drawCollectorInfo,
  drawInlineText,
  drawRulesBox,
} from "./common";
import { DESIGN_1200, type CardTemplate, type TemplateContext } from "./types";

const BASE = "m15";

const NAME = { x: 386, baseline: 511, size: 157.5, stretch: 1.03, iconShift: 227 };
const MANA = { right: 2919, baseline: 506, size: 180, shadow: { dx: -3, dy: 11.5 } };
const TYPE = { x: 384, baseline: 2650, size: 132.8, stretch: 1.03, indicatorShift: 140 };
const PT = { centerX: 2727.5, baseline: 4030, size: 159, maxWidth: 400 };
const LEGAL = { x: 327, topBaseline: 4102, bottomBaseline: 4177, size: 69 };
/** Inner padding between the textbox edge and the text. */
const TEXT_PAD = { x: 42, y: 40 };
const RULES = { maxSize: 150, minSize: 66 };
/** The divider layer's ink centre in normal.psd. */
const DIVIDER_CENTER_Y = 3321;
/** Transform / modal icon in the name bar, and the other face's P/T on a transform front. */
const ICON_BOX: Box = { x: 317, y: 350, w: 214, h: 214 };
const FLIP_PT = { right: 2921, baseline: 3771, size: 117, color: "#4a4a4a" };
/** The strip at the bottom of a modal double-faced card naming its other face. */
const MDFC_STRIP = { leftX: 341, rightX: 1447, baseline: 3963, leftSize: 95, rightSize: 100 };

/** Colour of the large symbol in a basic land's textbox. */
const BASIC_LAND_SYMBOL: Record<string, string> = {
  W: "#cfc59a",
  U: "#0e73b2",
  B: "#2b2624",
  R: "#d3272c",
  G: "#0f8345",
  C: "#8f9aa0",
};

interface Variant {
  /** Asset folder holding this face's pinlines, name bars and shadows. */
  assets: string;
  /** Vertical offset of this PSD relative to normal.psd. */
  dy: number;
  /** Dark name bars with white text (back faces). */
  dark: boolean;
  icon: "none" | "transform" | "mdfc";
}

const PLAIN: Variant = { assets: BASE, dy: 0, dark: false, icon: "none" };

function variantFor(layout: string, side: "front" | "back" | undefined): Variant {
  const back = side === "back";
  if (layout === "transform") return { assets: back ? "tf-back" : "tf-front", dy: -8, dark: back, icon: "transform" };
  if (layout === "modal_dfc") return { assets: back ? "mdfc-back" : "mdfc-front", dy: -8, dark: back, icon: "mdfc" };
  // A meld card's front is framed like a transforming card.
  if (layout === "meld") return { assets: "tf-front", dy: -8, dark: false, icon: "transform" };
  return PLAIN;
}

/** Types whose rules text needs its own layout, wherever they appear. */
const OTHER_LAYOUTS = /\b(Planeswalker|Battle|Saga|Class|Case|Plane|Scheme|Phenomenon|Conspiracy|Vanguard)\b/;

const faceTypes = (card: Card) =>
  card.card_faces?.length ? card.card_faces.map((f) => f.type_line ?? "") : [card.type_line ?? ""];

const plainFaces = (card: Card) => faceTypes(card).every((t) => !OTHER_LAYOUTS.test(t));

/** Reduces a type line to the one word a modal card's strip shows for its other face. */
function mainType(typeLine: string): string {
  const words = typeLine.split("—")[0].trim().split(/\s+/);
  return words[words.length - 1] ?? "";
}

async function render({ ctx, card, art, layer, manifest }: TemplateContext): Promise<void> {
  const variant = variantFor(card.layout, card.side);
  const { assets, dy } = variant;
  const frame = getFrameDetails(card);
  const { references: ref, width, height } = await manifest(assets);
  const artBox = frame.isColorless ? ref["full-art-frame"] : ref["art-frame"];
  const textbox = ref["textbox-reference"];
  const ptRef = ref["pt-reference"];
  const ink = variant.dark ? "#fff" : "#000";
  const otherFrame = card.other ? getFrameDetails(card.other) : null;

  /** A layer from normal.psd, moved to where this PSD has it. */
  const shared = async (group: string, name: string): Promise<LoadedLayer> => {
    const found = await layer(BASE, group, name);
    return { ...found, y: found.y + dy };
  };
  /** A layer from this face's own PSD, falling back to a neutral one if the colour is missing. */
  const own = (group: string, name: string, fallback: string) =>
    layer(assets, group, name).catch(() => layer(assets, group, fallback));

  const pinlineGroup = frame.isLand ? "land-pinlines-and-textbox" : "pinlines-and-textbox";
  // Kick off every download first so they run in parallel, then draw in stacking order.
  const pending = {
    background: shared("background", frame.background),
    shadows: layer(assets, "misc", "Shadows"),
    pinlines: own(pinlineGroup, frame.pinlines, frame.isLand ? "Land" : "Gold").catch(() =>
      layer(assets, "pinlines-and-textbox", "Artifact"),
    ),
    crown: frame.isLegendary ? shared("legendary-crown", frame.crown) : null,
    border: shared("border", frame.isLegendary ? "Legendary Border" : "Normal Border"),
    lowerBorder: shared("border", "Full Art Border (leave on)"),
    twins: own("name-and-title-boxes", frame.twins, "Gold"),
    ptBox: frame.isCreature
      ? variant.dark
        ? own("pt-box", frame.ptBox, "Gold")
        : shared("pt-box", frame.ptBox)
      : null,
    indicator: frame.colorIndicator ? shared("color-indicator", frame.colorIndicator) : null,
    divider: card.flavorText && card.oracleText ? shared("misc", "Divider") : null,
    circle: variant.icon === "transform" ? layer(assets, "misc", "Circle") : null,
    mdfcTop: variant.icon === "mdfc" ? own("mdfc-top", frame.twins === "Land" ? "Colorless" : frame.twins, "Colorless") : null,
    mdfcBottom:
      variant.icon === "mdfc" && otherFrame
        ? own("mdfc-bottom", otherFrame.twins === "Land" || otherFrame.twins === "Artifact" ? "Colorless" : otherFrame.twins, "Colorless")
        : null,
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
  drawLayer(ctx, await pending.shadows);
  drawLayer(ctx, await pending.pinlines);
  if (pending.crown) drawLayer(ctx, await pending.crown);
  drawLayer(ctx, await pending.border);
  drawLayer(ctx, await pending.lowerBorder);
  drawLayer(ctx, await pending.twins);
  if (pending.ptBox) drawLayer(ctx, await pending.ptBox);
  if (pending.indicator) drawLayer(ctx, await pending.indicator);
  if (pending.mdfcTop) drawLayer(ctx, await pending.mdfcTop);
  if (pending.mdfcBottom) drawLayer(ctx, await pending.mdfcBottom);
  if (pending.circle) {
    drawLayer(ctx, await pending.circle);
    await drawTransformIcon();
  }

  // Name bar: mana cost first, so the name knows how much room is left.
  const costWidth = drawManaCost(
    ctx,
    splitSymbols(card.manaCost),
    MANA.right,
    MANA.baseline + dy,
    MANA.size,
    MANA.shadow,
  );
  const nameX = NAME.x + (variant.icon === "none" ? 0 : NAME.iconShift);
  drawLine(ctx, card.name, nameX, NAME.baseline + dy, {
    family: FONT.title,
    size: NAME.size,
    stretch: NAME.stretch,
    color: ink,
    maxWidth: (costWidth ? MANA.right - costWidth - 50 : MANA.right - 30) - nameX,
  });

  // Type bar: set symbol first, for the same reason.
  const symbolLeft = await drawExpansionSymbol(ctx, card.set, card.rarity, ref["expansion-reference"]);
  const typeX = TYPE.x + (frame.colorIndicator ? TYPE.indicatorShift : 0);
  drawLine(ctx, card.typeLine, typeX, TYPE.baseline + dy, {
    family: FONT.title,
    size: TYPE.size,
    stretch: TYPE.stretch,
    color: ink,
    maxWidth: symbolLeft - 40 - typeX,
  });

  const flipPT = flipsidePT();
  await drawRules();

  if (frame.isCreature) {
    drawLine(ctx, `${card.power}/${card.toughness}`, PT.centerX, PT.baseline + dy, {
      family: FONT.title,
      size: PT.size,
      color: frame.isVehicle || variant.dark ? "#fff" : "#000",
      align: "center",
      maxWidth: PT.maxWidth,
    });
  }
  if (flipPT) {
    drawLine(ctx, flipPT, FLIP_PT.right, FLIP_PT.baseline + dy, {
      family: FONT.title,
      size: FLIP_PT.size,
      color: FLIP_PT.color,
      align: "right",
    });
  }
  if (variant.icon === "mdfc" && card.other) drawMdfcStrip();

  drawCollectorInfo(ctx, card, LEGAL);

  /** The back face's power/toughness, shown small on the front of a transforming card. */
  function flipsidePT(): string | null {
    const other = card.other;
    if (card.layout !== "transform" || card.side !== "front" || !other) return null;
    return other.power !== undefined && other.toughness !== undefined ? `${other.power}/${other.toughness}` : null;
  }

  async function drawTransformIcon() {
    const effect =
      card.layout === "meld"
        ? "meld"
        : card.frameEffects.find((e) => e.endsWith("dfc")) ?? "sunmoondfc";
    const box = { ...ICON_BOX, y: ICON_BOX.y + dy };
    const glyphs = TRANSFORM_GLYPHS[effect];
    if (glyphs) {
      drawCenteredGlyph(ctx, card.side === "back" ? glyphs.back : glyphs.front, FONT.icons, 192, box, "#000");
      return;
    }
    // The rarer icons are exported as images; fall back to the sun and moon if one is missing.
    const image = await layer(assets, "transform-icon", effect).catch(() => null);
    if (image) drawLayer(ctx, image);
    else {
      const fallback = TRANSFORM_GLYPHS.sunmoondfc;
      drawCenteredGlyph(ctx, card.side === "back" ? fallback.back : fallback.front, FONT.icons, 192, box, "#000");
    }
  }

  function drawMdfcStrip() {
    const other = card.other!;
    const baseline = MDFC_STRIP.baseline;
    // The strip takes the other face's colour; only the white one is light enough to need dark text.
    const color = otherFrame?.twins === "W" ? "#000" : "#fff";
    drawLine(ctx, mainType(other.typeLine), MDFC_STRIP.leftX, baseline, {
      family: FONT.title,
      size: MDFC_STRIP.leftSize,
      color,
    });
    // The other face's cost, or for a land the mana ability it offers.
    const land = /^\{T\}: Add [^.]{1,24}\.$/m.exec(other.oracleText);
    const hint = other.manaCost || (land ? land[0] : "");
    if (hint) drawInlineText(ctx, hint, MDFC_STRIP.rightX, baseline, MDFC_STRIP.rightSize, color, "right", 620);
  }

  async function drawRules() {
    const inner = {
      x: textbox.x + TEXT_PAD.x,
      y: textbox.y + TEXT_PAD.y,
      w: textbox.w - TEXT_PAD.x * 2,
      h: textbox.h - TEXT_PAD.y * 2,
    };

    // Basic lands show one large mana symbol instead of their reminder text.
    const basic = /^\(\{T\}: Add (\{[WUBRGC]\})\.\)$/.exec(card.oracleText.trim());
    if (basic && /\bBasic\b/.test(card.typeLine)) {
      const glyph = symbolGlyphs(basic[1])?.[1];
      if (glyph) {
        const size = 1050;
        drawLine(ctx, glyph.char, textbox.x + textbox.w / 2, textbox.y + textbox.h / 2 + size * 0.32, {
          family: FONT.symbols,
          size,
          color: BASIC_LAND_SYMBOL[basic[1][1]],
          align: "center",
        });
        return;
      }
    }

    const avoid: Box[] = [];
    if (frame.isCreature) avoid.push({ x: ptRef.x - 30, y: ptRef.y - 16, w: 0, h: 0 });
    if (flipPT) avoid.push({ x: FLIP_PT.right - 330, y: FLIP_PT.baseline + dy - 110, w: 0, h: 0 });

    const divider = pending.divider ? await pending.divider : null;
    drawRulesBox(ctx, [...parseOracleText(card.oracleText), ...parseFlavorText(card.flavorText)], inner, {
      ...RULES,
      centerShort: true,
      avoid,
      divider: divider ? { layer: divider, centerY: DIVIDER_CENTER_Y + dy } : undefined,
    });
  }
}

const base = { label: "Modern frame (HD)", ...DESIGN_1200, render };

/** Ordinary single-faced cards, plus the front half of meld pairs. */
export const m15Template: CardTemplate = {
  ...base,
  id: "m15",
  faces: 1,
  supports: (card) =>
    !card.card_faces?.length &&
    plainFaces(card) &&
    (card.layout === "normal" || (card.layout === "meld" && !!card.mana_cost)),
};

/** Transforming and modal double-faced cards whose faces are both ordinary frames. */
export const doubleFacedTemplate: CardTemplate = {
  ...base,
  id: "m15-dfc",
  faces: 2,
  supports: (card) =>
    (card.layout === "transform" || card.layout === "modal_dfc") &&
    card.card_faces?.length === 2 &&
    !!card.card_faces[0].image_uris &&
    plainFaces(card),
};
