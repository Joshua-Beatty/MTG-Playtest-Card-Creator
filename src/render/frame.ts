import type { FaceData, ManaColor } from "./types";

/**
 * Frame selection: which coloured frame pieces a card uses.
 *
 * The names match the layer names inside the exported templates ("W", "WU",
 * "Gold", "Artifact", ...), so a template can look a piece up directly.
 */
export interface FrameDetails {
  /** The textured outer frame. */
  background: string;
  /** Pinlines and textbox fill. Two-colour cards get a blended pair such as "WU". */
  pinlines: string;
  /** Name and type bars. */
  twins: string;
  /** Power/toughness box, when the card has one. */
  ptBox: string;
  /** Legendary crown colour, used only when `isLegendary`. */
  crown: string;
  /** Colour indicator dot name, or null when the card has none we can draw. */
  colorIndicator: string | null;
  isLand: boolean;
  isCreature: boolean;
  isLegendary: boolean;
  isVehicle: boolean;
  isHybrid: boolean;
  /** Colourless non-artifact spells (Eldrazi and similar) use a full-art treatment. */
  isColorless: boolean;
}

/** Two-colour layer names as the templates spell them (ally pairs first, then enemy pairs). */
const PAIRS = ["WU", "UB", "BR", "RG", "GW", "WB", "BG", "GU", "UR", "RW"];

export function pairName(a: ManaColor, b: ManaColor): string {
  const found = PAIRS.find((p) => p.includes(a) && p.includes(b));
  if (!found || a === b) throw new Error(`not a colour pair: ${a}${b}`);
  return found;
}

const hasType = (typeLine: string, type: string) =>
  new RegExp(`\\b${type}\\b`, "i").test(typeLine.split("—")[0]);

const hasSubtype = (typeLine: string, type: string) =>
  new RegExp(`\\b${type}\\b`, "i").test(typeLine.split("—")[1] ?? "");

/** True when every coloured symbol in the cost is a two-colour hybrid symbol. */
export function isHybridCost(manaCost: string): boolean {
  const symbols = manaCost.match(/\{[^}]+\}/g) ?? [];
  const hybrid = symbols.filter((s) => /^\{[WUBRG]\/[WUBRG]\}$/.test(s));
  const otherColored = symbols.filter(
    (s) => /[WUBRG]/.test(s) && !/^\{[WUBRG]\/[WUBRG]\}$/.test(s),
  );
  return hybrid.length > 0 && otherColored.length === 0;
}

const INDICATORS = new Set(["W", "U", "B", "R", "G", ...PAIRS, "UBR"]);

export function getFrameDetails(card: FaceData): FrameDetails {
  const isLand = hasType(card.typeLine, "Land");
  const isArtifact = hasType(card.typeLine, "Artifact");
  const isVehicle = hasSubtype(card.typeLine, "Vehicle");
  const flags = {
    isLand,
    isCreature: card.power !== undefined && card.toughness !== undefined,
    isLegendary: hasType(card.typeLine, "Legendary"),
    isVehicle,
    isHybrid: false,
    isColorless: false,
  };

  const indicatorName = card.colorIndicator.length
    ? card.colorIndicator.length === 2
      ? pairName(card.colorIndicator[0], card.colorIndicator[1])
      : card.colorIndicator.join("")
    : null;
  const colorIndicator = indicatorName && INDICATORS.has(indicatorName) ? indicatorName : null;

  if (isLand) {
    // Lands are framed by the colours of mana they make, not by card colour.
    const made = card.producedMana;
    let pinlines = "Land";
    let twins = "Land";
    if (made.length === 1) pinlines = twins = made[0];
    else if (made.length === 2) pinlines = pairName(made[0], made[1]);
    else if (made.length >= 3) pinlines = twins = "Gold";
    return {
      ...flags,
      background: "Land",
      pinlines,
      twins,
      ptBox: twins,
      crown: pinlines,
      colorIndicator,
    };
  }

  const colors = card.colors;
  let background: string;
  let pinlines: string;
  let twins: string;

  if (colors.length === 0) {
    background = pinlines = twins = isArtifact ? "Artifact" : "Colorless";
    flags.isColorless = !isArtifact;
  } else if (colors.length === 1) {
    background = pinlines = twins = colors[0];
  } else if (colors.length === 2) {
    pinlines = pairName(colors[0], colors[1]);
    flags.isHybrid = isHybridCost(card.manaCost);
    // Hybrid cards blend the two colours in the frame itself; gold cards do not.
    background = flags.isHybrid ? pinlines : "Gold";
    twins = flags.isHybrid ? "Land" : "Gold";
  } else {
    background = pinlines = twins = "Gold";
  }

  // Coloured artifacts keep the artifact frame and show colour in the trim.
  if (isArtifact && colors.length > 0) background = "Artifact";
  if (isVehicle) background = "Vehicle";

  return {
    ...flags,
    background,
    pinlines,
    twins,
    ptBox: isVehicle ? "Vehicle" : twins,
    crown: pinlines,
    colorIndicator,
  };
}
