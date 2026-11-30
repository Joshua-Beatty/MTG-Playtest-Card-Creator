/**
 * Adventure cards: the textbox is an open book, with the adventure (its own
 * name, cost, type and rules) on the left page and the card's rules on the right.
 *
 * Built from normal-vector.psd, an 800 DPI document (2176x2960).
 */
import { FONT, drawBlended, drawCover, drawLayer, drawLine, drawManaCost, type Box } from "../draw";
import { drawExpansionSymbol } from "../expansionSymbol";
import { getFrameDetails } from "../frame";
import { parseFlavorText, parseOracleText } from "../text/rulesText";
import { splitSymbols } from "../text/symbols";
import { drawCollectorInfo, drawRulesBox } from "./common";
import { DESIGN_800, type CardTemplate, type TemplateContext } from "./types";

const ASSETS = "adventure";

const NAME = { x: 263, baseline: 348, size: 105, stretch: 1.03 };
const MANA = { right: 1937, baseline: 340, size: 120, shadow: { dx: -2, dy: 7.7 } };
const TYPE = { x: 263, baseline: 1758, size: 88.5, stretch: 1.03 };
const PT = { centerX: 1802, baseline: 2672, size: 103.5, maxWidth: 260 };
const LEGAL = { x: 218, topBaseline: 2735, bottomBaseline: 2785, size: 46 };
const RULES = { maxSize: 88, minSize: 40 };
/** The left page's banners. */
const ADVENTURE = {
  nameX: 257,
  nameBaseline: 1930,
  nameSize: 84.5,
  costRight: 1057,
  costBaseline: 1924,
  costSize: 97,
  typeX: 257,
  typeBaseline: 2038,
  typeSize: 78,
};
/** Ink centre of the flavour divider in the PSD. */
const DIVIDER_CENTER_Y = 2388;

const MONO = new Set(["W", "U", "B", "R", "G"]);

async function render({ ctx, card, art, layer, manifest }: TemplateContext): Promise<void> {
  const frame = getFrameDetails(card);
  const adventure = card.other;
  const { references: ref, width, height } = await manifest(ASSETS);
  const artBox = ref["art-frame"];

  // Each group has its own spelling and its own gaps; map frame names onto what exists.
  const plain = (name: string) => (name === "Colorless" ? "Artifact" : name.length === 2 && !MONO.has(name) ? "Gold" : name);
  const pinlineName = (name: string) => (name === "Artifact" || name === "Colorless" ? "Artifact and Colorless" : name);
  const pair = frame.pinlines.length === 2 ? [...frame.pinlines] : null;
  const book = MONO.has(frame.twins) ? frame.twins : "Gold";

  const pending = {
    background: layer(ASSETS, "background", plain(frame.background)),
    outline: layer(ASSETS, "misc", "Art Frame Outline"),
    pinlines: pair
      ? Promise.all(pair.map((c) => layer(ASSETS, "pinlines", c)))
      : layer(ASSETS, "pinlines", pinlineName(frame.pinlines)).then((l) => [l]),
    storybook: layer(ASSETS, "storybook", book),
    border: layer(ASSETS, "misc", "Border"),
    twins: layer(ASSETS, "name-and-title-boxes", plain(frame.twins)),
    ptBox: frame.isCreature ? layer(ASSETS, "pt-box", plain(frame.ptBox)) : null,
    divider: card.flavorText && card.oracleText ? layer(ASSETS, "misc", "Divider") : null,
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
  drawLayer(ctx, await pending.outline);
  const pinlines = await pending.pinlines;
  if (pinlines.length === 2) drawBlended(ctx, pinlines[0], pinlines[1]);
  else drawLayer(ctx, pinlines[0]);
  drawLayer(ctx, await pending.storybook);
  drawLayer(ctx, await pending.border);
  drawLayer(ctx, await pending.twins);
  if (pending.ptBox) drawLayer(ctx, await pending.ptBox);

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

  // Right page: the card's own rules.
  const page = ref["textbox-reference"];
  const ptRef = ref["pt-reference"];
  const avoid: Box[] = frame.isCreature ? [{ x: ptRef.x - 20, y: ptRef.y - 10, w: 0, h: 0 }] : [];
  const divider = pending.divider ? await pending.divider : null;
  drawRulesBox(
    ctx,
    [...parseOracleText(card.oracleText), ...parseFlavorText(card.flavorText)],
    { x: page.x + 58, y: page.y + 26, w: page.w - 58 - 34, h: page.h - 52 },
    { ...RULES, avoid, divider: divider ? { layer: divider, centerY: DIVIDER_CENTER_Y } : undefined },
  );

  // Left page: the adventure.
  if (adventure) {
    const adventureCost = drawManaCost(
      ctx,
      splitSymbols(adventure.manaCost),
      ADVENTURE.costRight,
      ADVENTURE.costBaseline,
      ADVENTURE.costSize,
      { dx: -1.6, dy: 6.2 },
    );
    drawLine(ctx, adventure.name, ADVENTURE.nameX, ADVENTURE.nameBaseline, {
      family: FONT.title,
      size: ADVENTURE.nameSize,
      color: "#fff",
      maxWidth: ADVENTURE.costRight - adventureCost - 24 - ADVENTURE.nameX,
    });
    drawLine(ctx, adventure.typeLine, ADVENTURE.typeX, ADVENTURE.typeBaseline, {
      family: FONT.title,
      size: ADVENTURE.typeSize,
      color: "#fff",
      maxWidth: ADVENTURE.costRight - ADVENTURE.typeX,
    });
    const left = ref["textbox-reference-adventure"];
    drawRulesBox(
      ctx,
      parseOracleText(adventure.oracleText),
      { x: left.x + 32, y: left.y + 22, w: left.w - 32 - 44, h: left.h - 44 },
      RULES,
    );
  }

  if (frame.isCreature) {
    drawLine(ctx, `${card.power}/${card.toughness}`, PT.centerX, PT.baseline, {
      family: FONT.title,
      size: PT.size,
      color: frame.isVehicle ? "#fff" : "#000",
      align: "center",
      maxWidth: PT.maxWidth,
    });
  }
  drawCollectorInfo(ctx, card, LEGAL);
}

/** Cards with an adventure printed on the same face. */
export const adventureTemplate: CardTemplate = {
  ...DESIGN_800,
  id: "adventure",
  label: "Modern frame (HD)",
  faces: 1,
  supports: (card) => card.layout === "adventure" && card.card_faces?.length === 2 && !!card.image_uris,
  render,
};
