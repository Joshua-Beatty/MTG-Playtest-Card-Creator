import { describe, expect, it } from "vitest";
import { getFrameDetails, isHybridCost } from "./frame";
import { fitText, layoutText, type LayoutMetrics, type Measurer } from "./text/layout";
import { parseFlavorText, parseOracleText, typographic } from "./text/rulesText";
import { splitSymbols, symbolGlyphs } from "./text/symbols";
import type { Card } from "scryfall-api";
import { templatesFor } from "./templates";
import { parseAbilities } from "./templates/planeswalker";
import { parseClass, parseSaga, pinlineColors } from "./templates/vertical";
import { manaFromText, orderColors, toRenderCard, type RenderCard } from "./types";

function card(overrides: Partial<RenderCard>): RenderCard {
  return {
    name: "Test",
    manaCost: "",
    typeLine: "Instant",
    oracleText: "",
    flavorText: "",
    colors: [],
    colorIndicator: [],
    producedMana: [],
    artist: "",
    set: "TST",
    collectorNumber: "1",
    rarity: "common",
    lang: "EN",
    layout: "normal",
    frameEffects: [],
    ...overrides,
  };
}

describe("frame selection", () => {
  it("uses one colour throughout for mono-coloured cards", () => {
    const frame = getFrameDetails(card({ colors: ["R"], manaCost: "{R}" }));
    expect(frame).toMatchObject({ background: "R", pinlines: "R", twins: "R", isLand: false });
  });

  it("gives gold cards blended pinlines on a gold frame", () => {
    const frame = getFrameDetails(card({ colors: ["U", "R"], manaCost: "{U}{U}{U}{R}{R}{R}" }));
    expect(frame).toMatchObject({ background: "Gold", pinlines: "UR", twins: "Gold", isHybrid: false });
  });

  it("blends the frame itself for hybrid cards", () => {
    const frame = getFrameDetails(card({ colors: ["W", "G"], manaCost: "{1}{G/W}{G/W}" }));
    expect(frame).toMatchObject({ background: "GW", pinlines: "GW", twins: "Land", isHybrid: true });
  });

  it("uses gold for three or more colours", () => {
    const frame = getFrameDetails(card({ colors: ["W", "U", "B"], manaCost: "{W}{U}{B}" }));
    expect(frame).toMatchObject({ background: "Gold", pinlines: "Gold", twins: "Gold" });
  });

  it("keeps the artifact frame on coloured artifacts", () => {
    const frame = getFrameDetails(card({ colors: ["B"], typeLine: "Artifact Creature — Zombie", power: "2", toughness: "2" }));
    expect(frame).toMatchObject({ background: "Artifact", pinlines: "B", twins: "B", isCreature: true });
  });

  it("separates colourless artifacts from colourless spells", () => {
    expect(getFrameDetails(card({ typeLine: "Artifact" }))).toMatchObject({ background: "Artifact", isColorless: false });
    expect(getFrameDetails(card({ typeLine: "Legendary Creature — Eldrazi" }))).toMatchObject({
      background: "Colorless",
      isColorless: true,
      isLegendary: true,
    });
  });

  it("gives vehicles their own frame and P/T box", () => {
    const frame = getFrameDetails(card({ typeLine: "Artifact — Vehicle", power: "3", toughness: "3" }));
    expect(frame).toMatchObject({ background: "Vehicle", ptBox: "Vehicle", twins: "Artifact", isVehicle: true });
  });

  it("frames lands by the mana they produce", () => {
    const land = (producedMana: RenderCard["producedMana"]) =>
      getFrameDetails(card({ typeLine: "Land", producedMana }));
    expect(land([])).toMatchObject({ background: "Land", pinlines: "Land", twins: "Land", isLand: true });
    expect(land(["G"])).toMatchObject({ pinlines: "G", twins: "G" });
    expect(land(["U", "R"])).toMatchObject({ pinlines: "UR", twins: "Land" });
    expect(land(["W", "U", "B", "R", "G"])).toMatchObject({ pinlines: "Gold", twins: "Gold" });
  });

  it("does not treat a subtype as a card type", () => {
    // "Land" here is only part of a creature's subtype line.
    const frame = getFrameDetails(card({ colors: ["G"], typeLine: "Creature — Elf Landwalker" }));
    expect(frame.isLand).toBe(false);
  });

  it("names colour indicators the way the template layers are named", () => {
    expect(getFrameDetails(card({ colorIndicator: ["U"] })).colorIndicator).toBe("U");
    expect(getFrameDetails(card({ colorIndicator: ["W", "G"] })).colorIndicator).toBe("GW");
    expect(getFrameDetails(card({ colorIndicator: ["W", "U", "B", "R", "G"] })).colorIndicator).toBeNull();
  });

  it("detects hybrid costs", () => {
    expect(isHybridCost("{1}{G/W}{G/W}")).toBe(true);
    expect(isHybridCost("{G}{G/W}")).toBe(false);
    expect(isHybridCost("{2}{W}{U}")).toBe(false);
  });

  it("orders colours WUBRG and drops non-colours", () => {
    expect(orderColors(["G", "C", "W"])).toEqual(["W", "G"]);
    expect(orderColors(undefined)).toEqual([]);
  });
});

describe("symbols", () => {
  it("splits a mana cost", () => {
    expect(splitSymbols("{2}{W/U}{R}")).toEqual(["{2}", "{W/U}", "{R}"]);
  });

  it("stacks a circle and a glyph for plain symbols", () => {
    expect(symbolGlyphs("{R}")?.map((g) => g.char).join("")).toBe("or");
    expect(symbolGlyphs("{7}")?.map((g) => g.char).join("")).toBe("o7");
    expect(symbolGlyphs("{12}")?.map((g) => g.char).join("")).toBe("oC");
    expect(symbolGlyphs("{T}")?.map((g) => g.char).join("")).toBe("ot");
  });

  it("builds hybrid and Phyrexian symbols from halves", () => {
    expect(symbolGlyphs("{W/U}")?.map((g) => g.char).join("")).toBe("QqLS");
    expect(symbolGlyphs("{2/G}")?.map((g) => g.char).join("")).toBe("QqWV");
    expect(symbolGlyphs("{U/P}")?.map((g) => g.char).join("")).toBe("Qp");
    expect(symbolGlyphs("{G/W/P}")?.map((g) => g.char).join("")).toBe("Qqyz");
  });

  it("returns null for symbols the font cannot draw", () => {
    expect(symbolGlyphs("{100}")).toBeNull();
    expect(symbolGlyphs("{HW}")).toBeNull();
  });
});

describe("rules text", () => {
  it("italicises reminder text and keeps symbols inside it", () => {
    const [p] = parseOracleText("Flying ({T}: This can't be blocked.)");
    expect(p.inlines).toEqual([
      { kind: "text", text: "Flying ", italic: false },
      { kind: "text", text: "(", italic: true },
      { kind: "symbol", symbol: "{T}" },
      { kind: "text", text: ": This can't be blocked.)", italic: true },
    ]);
  });

  it("italicises ability words but not keyword abilities", () => {
    const [landfall] = parseOracleText("Landfall — Whenever a land enters, add {G}.");
    expect(landfall.inlines[0]).toEqual({ kind: "text", text: "Landfall", italic: true });
    expect(landfall.inlines[1]).toMatchObject({ italic: false });

    const [boast] = parseOracleText("Boast — {1}{R}: Draw a card.");
    expect(boast.inlines.every((i) => i.kind === "symbol" || !i.italic)).toBe(true);

    // No space-dash-space lead: a keyword with a cost, not an ability word.
    const [escape] = parseOracleText("Escape—{R}{R}, Exile five other cards from your graveyard.");
    expect(escape.inlines[0]).toEqual({ kind: "text", text: "Escape—", italic: false });
  });

  it("does not italicise modal headers", () => {
    const paragraphs = parseOracleText("Choose one —\n• Draw a card.\n• Gain 3 life.");
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs.flatMap((p) => p.inlines).every((i) => i.kind === "symbol" || !i.italic)).toBe(true);
  });

  it("makes flavour text italic except *marked* words", () => {
    const [p] = parseFlavorText("It reads *Necronomicon* aloud.");
    expect(p.flavor).toBe(true);
    expect(p.inlines).toEqual([
      { kind: "text", text: "It reads ", italic: true },
      { kind: "text", text: "Necronomicon", italic: false },
      { kind: "text", text: " aloud.", italic: true },
    ]);
  });

  it("curls quotes and apostrophes", () => {
    expect(typographic(`"Don't," she said.`)).toBe("“Don’t,” she said.");
    expect(typographic("Urza's Tower")).toBe("Urza’s Tower");
  });
});

describe("text layout", () => {
  // Every character is half the font size wide; symbols are one font size wide.
  const measurer: Measurer = {
    text: (text, _italic, size) => text.length * size * 0.5,
    symbol: (_symbol, size) => size,
  };
  const metrics: LayoutMetrics = { leading: 1, paragraphGap: 0.25, flavorGap: 0.5, ascent: 0.7, descent: 0.2 };
  const words = (line: { atoms: { kind: string; text?: string }[] }) =>
    line.atoms.map((a) => (a.kind === "text" ? a.text : "*")).join(" ");

  it("wraps at word boundaries", () => {
    // 10px font: 5px per character, 100px wide = 20 characters per line.
    const block = layoutText(parseOracleText("aaaa bbbb cccc dddd eeee ffff"), 100, 10, measurer, metrics);
    expect(block.lines.map(words)).toEqual(["aaaa bbbb cccc dddd", "eeee ffff"]);
    expect(block.lines[1].baseline - block.lines[0].baseline).toBe(10);
  });

  it("keeps a symbol attached to the punctuation that follows it", () => {
    const block = layoutText(parseOracleText("aaaa bbbb cccc ddd {T}: eeee"), 100, 10, measurer, metrics);
    // "{T}:" does not fit after "ddd" and must move to the next line as one unit.
    expect(block.lines.map(words)).toEqual(["aaaa bbbb cccc ddd", "* : eeee"]);
    const [symbol, colon] = block.lines[1].atoms;
    expect(colon.x).toBe(symbol.x + symbol.width);
  });

  it("adds paragraph gaps and places the flavour divider", () => {
    const paragraphs = [...parseOracleText("aaaa\nbbbb"), ...parseFlavorText("cccc")];
    const block = layoutText(paragraphs, 100, 10, measurer, metrics);
    const [a, b, c] = block.lines.map((l) => l.baseline);
    expect(b - a).toBeCloseTo(12.5);
    expect(c - b).toBeCloseTo(15);
    // Midway between the rules descender (b + 2) and the flavour ascender (c - 7).
    expect(block.dividerY).toBeCloseTo((b + 2 + c - 7) / 2);
    expect(block.height).toBeCloseTo(c + 2);
  });

  it("shrinks text until it fits the box", () => {
    const paragraphs = parseOracleText("aaaa bbbb cccc dddd eeee ffff gggg hhhh");
    const roomy = fitText(paragraphs, { width: 400, height: 100, maxSize: 20, minSize: 6 }, measurer, metrics);
    expect(roomy.size).toBe(20);
    const tight = fitText(paragraphs, { width: 100, height: 30, maxSize: 20, minSize: 6 }, measurer, metrics);
    expect(tight.size).toBeLessThan(20);
    expect(tight.height).toBeLessThanOrEqual(30);
  });

  it("honours an extra acceptance test", () => {
    const paragraphs = parseOracleText("aaaa bbbb");
    const block = fitText(
      paragraphs,
      { width: 400, height: 100, maxSize: 20, minSize: 6, accept: (b) => b.size <= 12 },
      measurer,
      metrics,
    );
    expect(block.size).toBe(12);
  });
});

describe("card faces", () => {
  const delver = {
    name: "Delver of Secrets // Insectile Aberration",
    layout: "transform",
    set: "isd",
    card_faces: [
      { name: "Delver of Secrets", mana_cost: "{U}", type_line: "Creature — Human Wizard", oracle_text: "Transform.", colors: ["U"], power: "1", toughness: "1", image_uris: { art_crop: "front.jpg" } },
      { name: "Insectile Aberration", mana_cost: "", type_line: "Creature — Human Insect", oracle_text: "Flying", colors: ["U"], color_indicator: ["U"], power: "3", toughness: "2", image_uris: { art_crop: "back.jpg" } },
    ],
  } as unknown as Card;

  it("reads each side of a double-faced card and links the other", () => {
    const front = toRenderCard(delver, { face: 0 });
    expect(front).toMatchObject({ name: "Delver of Secrets", side: "front", artUrl: "front.jpg", power: "1" });
    expect(front.other).toMatchObject({ name: "Insectile Aberration", power: "3", toughness: "2" });
    const back = toRenderCard(delver, { face: 1 });
    expect(back).toMatchObject({ name: "Insectile Aberration", side: "back", artUrl: "back.jpg", colorIndicator: ["U"] });
  });

  it("treats an adventure as one face with a second half", () => {
    const giant = {
      name: "Bonecrusher Giant // Stomp",
      layout: "adventure",
      colors: ["R"],
      artist: "Victor",
      image_uris: { art_crop: "giant.jpg" },
      card_faces: [
        { name: "Bonecrusher Giant", mana_cost: "{2}{R}", type_line: "Creature — Giant", oracle_text: "...", power: "4", toughness: "3" },
        { name: "Stomp", mana_cost: "{1}{R}", type_line: "Instant — Adventure", oracle_text: "Stomp deals 2 damage to any target." },
      ],
    } as unknown as Card;
    const card = toRenderCard(giant);
    expect(card).toMatchObject({ name: "Bonecrusher Giant", side: undefined, colors: ["R"], artUrl: "giant.jpg", artist: "Victor" });
    expect(card.other).toMatchObject({ name: "Stomp", manaCost: "{1}{R}" });
  });

  it("drops the artist credit when art is replaced", () => {
    const card = toRenderCard({ name: "X", artist: "Someone", image_uris: { art_crop: "a.jpg" } } as unknown as Card, { art: "data:mine" });
    expect(card).toMatchObject({ artist: "", artUrl: "data:mine" });
  });

  it("reads the mana a land face makes from its text", () => {
    expect(manaFromText("{T}: Add {W}.")).toEqual(["W"]);
    expect(manaFromText("{T}: Add {U} or {R}.")).toEqual(["U", "R"]);
    expect(manaFromText("{T}: Add one mana of any color.")).toEqual(["W", "U", "B", "R", "G"]);
    expect(manaFromText("{T}: Add {C}.")).toEqual([]);
    expect(manaFromText("Flying")).toEqual([]);
  });
});

describe("template selection", () => {
  const pick = (card: Partial<Card>) => templatesFor(card as Card).map((t) => t.id);
  const faces = (...types: string[]) => types.map((type_line) => ({ type_line, image_uris: {} }));

  it("matches each layout to its template", () => {
    expect(pick({ layout: "normal", type_line: "Creature — Angel" })).toEqual(["m15"]);
    expect(pick({ layout: "normal", type_line: "Legendary Planeswalker — Jace" })).toEqual(["planeswalker"]);
    expect(pick({ layout: "saga", type_line: "Enchantment — Saga" })).toEqual(["vertical"]);
    expect(pick({ layout: "class", type_line: "Enchantment — Class" })).toEqual(["vertical"]);
    expect(pick({ layout: "transform", card_faces: faces("Creature — Human", "Creature — Insect") } as Partial<Card>)).toEqual(["m15-dfc"]);
    expect(pick({ layout: "modal_dfc", card_faces: faces("Sorcery", "Land") } as Partial<Card>)).toEqual(["m15-dfc"]);
    expect(pick({ layout: "adventure", image_uris: {}, card_faces: faces("Creature — Giant", "Instant — Adventure") } as Partial<Card>)).toEqual(["adventure"]);
  });

  it("offers nothing for layouts that are not drawn yet", () => {
    expect(pick({ layout: "split", type_line: "Instant // Instant" })).toEqual([]);
    // Double-faced cards with a planeswalker, saga or battle face need frames that do not exist yet.
    expect(pick({ layout: "transform", card_faces: faces("Creature — Human", "Legendary Planeswalker — Arlinn") } as Partial<Card>)).toEqual([]);
    expect(pick({ layout: "transform", card_faces: faces("Battle — Siege", "Creature — Angel") } as Partial<Card>)).toEqual([]);
    // A saga that is also a creature has a power/toughness box the saga frame lacks.
    expect(pick({ layout: "saga", type_line: "Enchantment Creature — Saga", power: "4" })).toEqual([]);
  });
});

describe("layout-specific rules text", () => {
  it("splits planeswalker abilities from their loyalty costs", () => {
    expect(parseAbilities("Each opponent can't draw.\n+2: Look.\n0: Draw three: then put two back.\n\u22122: Return.\n\u2212X: Exile.")).toEqual([
      { text: "Each opponent can't draw." },
      { cost: "+2", text: "Look." },
      { cost: "0", text: "Draw three: then put two back." },
      { cost: "\u22122", text: "Return." },
      { cost: "\u2212X", text: "Exile." },
    ]);
  });

  it("splits a saga into its reminder and chapters", () => {
    const saga = parseSaga("(As this Saga enters, add a lore counter.)\nI, II \u2014 Create a token.\nIII \u2014 Draw a card.");
    expect(saga.reminder).toBe("(As this Saga enters, add a lore counter.)");
    expect(saga.chapters).toEqual([
      { numerals: ["I", "II"], text: "Create a token." },
      { numerals: ["III"], text: "Draw a card." },
    ]);
  });

  it("splits a class into levels, keeping multi-line level text together", () => {
    const cls = parseClass("(Gain the next level as a sorcery.)\nYou have no maximum hand size.\n{2}{U}: Level 2\nDraw two cards.\nScry 1.\n{4}{U}: Level 3\nWin.");
    expect(cls.reminder).toBe("(Gain the next level as a sorcery.)");
    expect(cls.levels).toEqual([
      { level: 1, text: "You have no maximum hand size." },
      { cost: "{2}{U}", level: 2, text: "Draw two cards.\nScry 1." },
      { cost: "{4}{U}", level: 3, text: "Win." },
    ]);
  });

  it("gives one pinline colour for a single piece and two for a pair", () => {
    expect(pinlineColors("R")).toHaveLength(1);
    expect(pinlineColors("Gold")).toHaveLength(1);
    expect(pinlineColors("UR")).toEqual([pinlineColors("U")[0], pinlineColors("R")[0]]);
  });
});
