/**
 * Mana and ability symbols, drawn with the Proxyglyph font.
 *
 * Proxyglyph builds each symbol from stacked glyphs: a zero-width backing
 * shape (the circle) followed by the glyph(s) drawn on top of it. Each glyph
 * gets its own colour, so a symbol is a short list of (character, colour).
 */
export interface SymbolGlyph {
  char: string;
  color: string;
}

const BLACK = "#000000";
const GREY = "#ccc2c1";

/** Circle colour for a plain coloured symbol. */
const FILL: Record<string, string> = {
  W: "#fffbd6",
  U: "#aae0fa",
  B: "#ccc2c1",
  R: "#f9a98f",
  G: "#9ad3af",
  C: GREY,
  "2": GREY,
};

/** Half-circle colours for hybrid symbols; black is darker so it reads against grey. */
const HYBRID_FILL: Record<string, string> = { ...FILL, B: "#9f928f" };

/** Small glyphs for the upper-left and lower-right halves of a hybrid symbol. */
const HYBRID_UPPER: Record<string, string> = { W: "L", U: "M", B: "N", R: "O", G: "P", "2": "W" };
const HYBRID_LOWER: Record<string, string> = { W: "R", U: "S", B: "T", R: "U", G: "V" };

/** Generic costs above nine use letter slots in the font. */
const BIG_NUMBERS: Record<string, string> = {
  "10": "A", "11": "B", "12": "C", "13": "D", "14": "E", "15": "F",
  "16": "G", "17": "Å", "18": "Æ", "19": "Ã", "20": "K",
};

const SIMPLE: Record<string, string> = {
  T: "t", Q: "l", X: "x", Y: "Y", Z: "Z", A: "i", "∞": "∞",
};

/**
 * Returns the glyph stack for a symbol such as "{W}", "{2/U}" or "{T}",
 * or null when the font has no drawing for it (the caller then falls back to text).
 */
export function symbolGlyphs(symbol: string): SymbolGlyph[] | null {
  const body = symbol.replace(/^\{|\}$/g, "").toUpperCase();
  const circle = (color: string, inner: string): SymbolGlyph[] => [
    { char: "o", color },
    { char: inner, color: BLACK },
  ];

  if (/^[WUBRGC]$/.test(body)) return circle(FILL[body], body.toLowerCase());
  if (/^\d$/.test(body)) return circle(GREY, body);
  if (BIG_NUMBERS[body]) return circle(GREY, BIG_NUMBERS[body]);
  if (SIMPLE[body]) return circle(GREY, SIMPLE[body]);
  if (body === "S") {
    return [
      { char: "o", color: GREY },
      { char: "m", color: "#ffffff" },
      { char: "n", color: BLACK },
    ];
  }
  if (body === "E") return [{ char: "e", color: BLACK }];
  if (body === "CHAOS") return [{ char: "?", color: BLACK }];

  const parts = body.split("/");
  // Phyrexian: {W/P}
  if (parts.length === 2 && parts[1] === "P" && FILL[parts[0]] && parts[0] !== "2") {
    return [
      { char: "Q", color: FILL[parts[0]] },
      { char: "p", color: BLACK },
    ];
  }
  // Hybrid: {W/U}, {2/W}
  if (parts.length === 2 && HYBRID_UPPER[parts[0]] && HYBRID_LOWER[parts[1]]) {
    return [
      { char: "Q", color: HYBRID_FILL[parts[1]] },
      { char: "q", color: FILL[parts[0]] },
      { char: HYBRID_UPPER[parts[0]], color: BLACK },
      { char: HYBRID_LOWER[parts[1]], color: BLACK },
    ];
  }
  // Hybrid Phyrexian: {W/U/P}
  if (parts.length === 3 && parts[2] === "P" && HYBRID_LOWER[parts[0]] && HYBRID_LOWER[parts[1]]) {
    return [
      { char: "Q", color: HYBRID_FILL[parts[1]] },
      { char: "q", color: FILL[parts[0]] },
      { char: "y", color: BLACK },
      { char: "z", color: BLACK },
    ];
  }
  return null;
}

/** Splits a mana cost like "{2}{W}{W}" into its symbols. */
export function splitSymbols(cost: string): string[] {
  return cost.match(/\{[^}]+\}/g) ?? [];
}
