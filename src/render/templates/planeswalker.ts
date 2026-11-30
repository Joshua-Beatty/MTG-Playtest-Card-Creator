/**
 * Planeswalkers: abilities in stacked rows, each loyalty ability with a cost
 * badge, and starting loyalty in the bottom corner.
 *
 * pw.psd holds two frames at 1200 DPI: "pw-3" for up to three abilities and
 * "pw-4", with a taller textbox, for more.
 */
import { FONT, canvasMeasurer, drawCover, drawLayer, drawLine, drawManaCost, drawTextBlock, type Box } from "../draw";
import { drawExpansionSymbol } from "../expansionSymbol";
import { getFrameDetails } from "../frame";
import { layoutText, type TextBlock } from "../text/layout";
import { parseOracleText } from "../text/rulesText";
import { splitSymbols } from "../text/symbols";
import { RULES_METRICS, drawCollectorInfo } from "./common";
import { DESIGN_1200, type CardTemplate, type TemplateContext } from "./types";

const ASSETS = "pw";

const NAME = { x: 386, baseline: 449, size: 157.5, stretch: 1.03 };
const MANA = { right: 2919, baseline: 443, size: 180, shadow: { dx: -3, dy: 11.5 } };
const TYPE = { x: 386, size: 132.8, stretch: 1.03, ascent: 98, indicatorShift: 140 };
const LEGAL = { x: 327, topBaseline: 4102, bottomBaseline: 4177, size: 69 };

/** Where things sit across an ability row. */
const ROW = {
  /** Left edge of ability text beside a cost badge, and of static text without one. */
  abilityX: 675,
  staticX: 549,
  rightPad: 44,
  colonX: 631,
  costCenterX: 431.5,
  maxSize: 136,
  minSize: 62,
  /** Smallest gap between rows and padding above the first and below the last, in font sizes. */
  gap: 0.55,
  pad: 0.35,
};
/** Baseline of the cost number below the top of each badge image. */
const BADGES: Record<string, { name: string; baseline: number }> = {
  "+": { name: "Plus", baseline: 164 },
  "0": { name: "Zero", baseline: 134 },
  "-": { name: "Minus", baseline: 133 },
};
const STARTING = { centerX: 2762, baseline: 4010, size: 150 };
/** Top of the type line's text in normal.psd, which the borrowed colour indicator is positioned against. */
const M15_TYPE_TOP = 2552;

interface Ability {
  /** Loyalty cost such as "+1", "−2" or "0"; undefined for static abilities. */
  cost?: string;
  text: string;
}

/** Splits planeswalker rules text into abilities, pulling out each loyalty cost. */
export function parseAbilities(oracleText: string): Ability[] {
  return oracleText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([+−-]?(?:\d+|X)): (.*)$/.exec(line);
      return match ? { cost: match[1], text: match[2] } : { text: line };
    });
}

async function render({ ctx, card, art, layer, manifest }: TemplateContext): Promise<void> {
  const frame = getFrameDetails(card);
  const abilities = parseAbilities(card.oracleText);
  const v = abilities.length > 3 ? "pw4" : "pw3";
  const { references: ref, width, height } = await manifest(ASSETS);
  const textbox = ref[`${v}-textbox-reference`];
  const typeBaseline = ref[`${v}-typeline`].y + TYPE.ascent;
  // This template has no artifact or land pieces; colourless stands in for both.
  const neutral = (name: string) => (name === "Artifact" || name === "Land" ? "Colorless" : name);

  const pending = {
    background: layer(ASSETS, `${v}-background`, neutral(frame.background)),
    shadows: layer(ASSETS, `${v}-misc`, "Shadows"),
    border: layer(ASSETS, `${v}-misc`, "Border"),
    textbox: layer(ASSETS, `${v}-misc`, "Textbox"),
    pinlines: layer(ASSETS, `${v}-pinlines`, neutral(frame.pinlines)),
    twins: layer(ASSETS, `${v}-name-and-title-boxes`, frame.twins === "Artifact" ? "Colorless" : frame.twins),
    indicator: frame.colorIndicator ? layer("m15", "color-indicator", frame.colorIndicator) : null,
    starting: card.loyalty ? layer(ASSETS, "loyalty", "Starting") : null,
    badges: Promise.all(
      abilities.map((a) => (a.cost ? layer(ASSETS, "loyalty", badgeFor(a.cost).name) : null)),
    ),
  };

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  if (art) drawArt(art, ref["art-frame"], ref["full-art-frame"]);
  drawLayer(ctx, await pending.background);
  drawLayer(ctx, await pending.shadows);
  drawLayer(ctx, await pending.border);
  drawLayer(ctx, await pending.textbox);
  drawLayer(ctx, await pending.pinlines);
  drawLayer(ctx, await pending.twins);
  if (pending.indicator) {
    const indicator = await pending.indicator;
    drawLayer(ctx, { ...indicator, y: indicator.y + (typeBaseline - TYPE.ascent - M15_TYPE_TOP) });
  }

  const costWidth = drawManaCost(ctx, splitSymbols(card.manaCost), MANA.right, MANA.baseline, MANA.size, MANA.shadow);
  drawLine(ctx, card.name, NAME.x, NAME.baseline, {
    family: FONT.title,
    size: NAME.size,
    stretch: NAME.stretch,
    color: "#000",
    maxWidth: (costWidth ? MANA.right - costWidth - 50 : MANA.right - 30) - NAME.x,
  });

  const symbolLeft = await drawExpansionSymbol(ctx, card.set, card.rarity, ref[`${v}-expansion-reference`]);
  const typeX = TYPE.x + (frame.colorIndicator ? TYPE.indicatorShift : 0);
  drawLine(ctx, card.typeLine, typeX, typeBaseline, {
    family: FONT.title,
    size: TYPE.size,
    stretch: TYPE.stretch,
    color: "#000",
    maxWidth: symbolLeft - 40 - typeX,
  });

  await drawAbilities();

  if (pending.starting && card.loyalty) {
    drawLayer(ctx, await pending.starting);
    drawLine(ctx, card.loyalty, STARTING.centerX, STARTING.baseline, {
      family: FONT.title,
      size: STARTING.size,
      color: "#fff",
      align: "center",
      maxWidth: 260,
    });
  }
  drawCollectorInfo(ctx, card, LEGAL);

  function badgeFor(cost: string) {
    return BADGES[cost.startsWith("+") ? "+" : /^[−-]/.test(cost) ? "-" : "0"];
  }

  /**
   * Art fills its frame; the translucent textbox below shows a blurred mirror
   * image of it, since Scryfall's crop stops where the printed textbox begins.
   */
  function drawArt(image: CanvasImageSource, frameBox: Box, fullBox: Box) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(fullBox.x, fullBox.y, fullBox.w, fullBox.h);
    ctx.clip();
    const bottom = frameBox.y + frameBox.h;
    ctx.save();
    ctx.translate(0, bottom * 2);
    ctx.scale(1, -1);
    ctx.filter = "blur(24px)";
    drawCover(ctx, image, frameBox);
    ctx.restore();
    ctx.filter = "none";
    drawCover(ctx, image, frameBox);
    ctx.restore();
  }

  async function drawAbilities() {
    if (!abilities.length) return;
    const measurer = canvasMeasurer(ctx);
    const right = textbox.x + textbox.w - ROW.rightPad;
    const loyaltyBox = ref["loyalty-reference"];
    const leftOf = (a: Ability) => (a.cost ? ROW.abilityX : ROW.staticX);

    /** Lays every ability out at one size and spaces the rows evenly; null if they do not fit. */
    const arrange = (size: number, lastRight: number) => {
      const blocks: TextBlock[] = abilities.map((a, i) =>
        layoutText(
          parseOracleText(a.text),
          (i === abilities.length - 1 ? lastRight : right) - leftOf(a),
          size,
          measurer,
          RULES_METRICS,
        ),
      );
      const needed =
        blocks.reduce((h, b) => h + b.height, 0) + (blocks.length - 1) * ROW.gap * size + 2 * ROW.pad * size;
      if (needed > textbox.h) return null;
      // Spare height is shared equally, so rows end up evenly spaced through the box.
      const slack = (textbox.h - needed) / blocks.length;
      let y = textbox.y + ROW.pad * size;
      const rows = blocks.map((block) => {
        const top = y + slack / 2;
        y += block.height + slack + ROW.gap * size;
        return { block, top };
      });
      return { size, rows };
    };

    /** Whether any line runs under the starting-loyalty badge in the corner. */
    const hitsLoyalty = (arranged: NonNullable<ReturnType<typeof arrange>>) =>
      !!card.loyalty &&
      arranged.rows.some(({ block, top }, i) =>
        block.lines.some(
          (line) =>
            leftOf(abilities[i]) + line.width > loyaltyBox.x - 20 &&
            top + line.baseline + RULES_METRICS.descent * block.size > loyaltyBox.y + 10,
        ),
      );

    // Largest size that fits, narrowing the last row before shrinking if it meets the loyalty badge.
    let chosen: ReturnType<typeof arrange> = null;
    for (let size = ROW.maxSize; size >= ROW.minSize && !chosen; size -= 2) {
      for (const lastRight of [right, loyaltyBox.x - 30]) {
        const arranged = arrange(size, lastRight);
        if (arranged && !hitsLoyalty(arranged)) {
          chosen = arranged;
          break;
        }
      }
    }
    chosen ??= arrange(ROW.minSize, loyaltyBox.x - 30) ?? arrange(ROW.minSize * 0.8, loyaltyBox.x - 30);
    if (!chosen) return;

    const badges = await pending.badges;
    chosen.rows.forEach(({ block, top }, i) => {
      const ability = abilities[i];
      const center = top + block.height / 2;
      const x = leftOf(ability);
      drawTextBlock(ctx, block, x, top, right - x, { color: "#000" });

      const badge = badges[i];
      if (ability.cost && badge) {
        const dy = center - (badge.y + badge.h / 2);
        drawLayer(ctx, { ...badge, y: badge.y + dy });
        drawLine(ctx, ability.cost, ROW.costCenterX, badge.y + dy + badgeFor(ability.cost).baseline, {
          family: FONT.title,
          size: 116,
          color: "#fff",
          align: "center",
          maxWidth: 230,
        });
        drawLine(ctx, ":", ROW.colonX, center + 38, { family: FONT.rules, size: 140, color: "#000", align: "center" });
      }
    });
  }
}

/** Single-faced planeswalkers. */
export const planeswalkerTemplate: CardTemplate = {
  ...DESIGN_1200,
  id: "planeswalker",
  label: "Modern frame (HD)",
  faces: 1,
  supports: (card) =>
    card.layout === "normal" && !card.card_faces?.length && /\bPlaneswalker\b/.test(card.type_line ?? ""),
  render,
};
