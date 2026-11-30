import { describe, expect, it } from "vitest";
import type { Card } from "scryfall-api";
import { choosePrinting, comparePrintings, isSameCard, isUniversesBeyond, needsBetterPrinting } from "./choosePrinting";

/** An ordinary printing; each test overrides only what it is about. */
function printing(overrides: Record<string, unknown> = {}): Card {
  return {
    id: "id",
    oracle_id: "oracle-1",
    name: "Sol Ring",
    set: "tst",
    released_at: "2020-01-01",
    lang: "en",
    games: ["paper"],
    digital: false,
    highres_image: true,
    frame: "2015",
    border_color: "black",
    full_art: false,
    textless: false,
    oversized: false,
    promo: false,
    image_uris: { large: "x" },
    ...overrides,
  } as unknown as Card;
}

const beyond = (overrides: Record<string, unknown> = {}) =>
  printing({ promo_types: ["surgefoil", "universesbeyond"], ...overrides });

describe("isUniversesBeyond", () => {
  it("reads the promo type and the triangle stamp", () => {
    expect(isUniversesBeyond(beyond())).toBe(true);
    expect(isUniversesBeyond(printing({ security_stamp: "triangle" }))).toBe(true);
    expect(isUniversesBeyond(printing())).toBe(false);
    expect(isUniversesBeyond(printing({ promo_types: ["boosterfun"], security_stamp: "oval" }))).toBe(false);
  });

  it("is what triggers a search for another printing", () => {
    expect(needsBetterPrinting(beyond())).toBe(true);
    expect(needsBetterPrinting(printing({ border_color: "borderless" }))).toBe(false);
  });
});

describe("choosePrinting", () => {
  it("prefers Commander Masters and Foundations Commander over a newer ordinary printing", () => {
    const newer = printing({ id: "newer", set: "abc", released_at: "2026-01-01" });
    const masters = printing({ id: "cmm", set: "cmm", released_at: "2023-08-04" });
    const foundations = printing({ id: "fdc", set: "fdc", released_at: "2024-11-15" });
    expect(choosePrinting([newer, masters])?.id).toBe("cmm");
    // Between the two preferred sets the newer one wins, as usual.
    expect(choosePrinting([newer, masters, foundations])?.id).toBe("fdc");
  });

  it("uses the preferred sets only to break ties", () => {
    const plain = printing({ id: "plain", set: "abc" });
    const borderlessMasters = printing({ id: "cmm", set: "cmm", border_color: "borderless" });
    const beyondMasters = beyond({ id: "ub", set: "cmm" });
    expect(choosePrinting([borderlessMasters, plain])?.id).toBe("plain");
    expect(choosePrinting([beyondMasters, plain])?.id).toBe("plain");
  });

  it("returns undefined for no printings and the only printing otherwise", () => {
    expect(choosePrinting([])).toBeUndefined();
    const only = beyond();
    expect(choosePrinting([only])).toBe(only);
  });

  it("prefers an in-universe printing over a newer Universes Beyond one", () => {
    const ub = beyond({ released_at: "2026-11-13" });
    const old = printing({ released_at: "2011-06-17" });
    expect(choosePrinting([ub, old])).toBe(old);
  });

  it("puts in-universe above every tie-breaker", () => {
    const ub = beyond();
    const ugly = printing({
      games: ["mtgo"],
      digital: true,
      lang: "fr",
      highres_image: false,
      full_art: true,
      frame: "1993",
      border_color: "white",
      promo: true,
    });
    expect(choosePrinting([ub, ugly])).toBe(ugly);
  });

  it("keeps a Universes Beyond printing when that is all there is", () => {
    const a = beyond({ released_at: "2023-01-01", border_color: "borderless" });
    const b = beyond({ released_at: "2022-01-01" });
    expect(choosePrinting([a, b])).toBe(b);
  });

  it("applies the tie-breakers in order", () => {
    // Each printing lacks exactly one quality, listed from most to least important.
    const flaws: Record<string, unknown>[] = [
      { games: ["arena"], digital: true },
      { lang: "ja" },
      { highres_image: false },
      { frame_effects: ["showcase"] },
      { frame: "1997" },
      { border_color: "white" },
      { promo: true },
    ];
    const cards = flaws.map((flaw) => printing({ ...flaw, released_at: "2025-01-01" }));
    for (let i = 0; i + 1 < cards.length; i++) {
      expect(comparePrintings(cards[i + 1], cards[i])).toBeLessThan(0);
      expect(choosePrinting([cards[i], cards[i + 1]])).toBe(cards[i + 1]);
    }
    // A flawless but older printing still beats all of them.
    const plain = printing({ released_at: "1999-01-01" });
    expect(choosePrinting([...cards, plain])).toBe(plain);
  });

  it("treats borderless, extended, full-art, textless and oversized as special", () => {
    const plain = printing({ released_at: "2010-01-01", frame_effects: ["legendary"] });
    for (const flaw of [
      { frame_effects: ["extendedart"] },
      { frame_effects: ["legendary", "inverted"] },
      { full_art: true },
      { textless: true },
      { oversized: true },
      { border_color: "borderless" },
    ]) {
      expect(choosePrinting([printing({ ...flaw, released_at: "2024-01-01" }), plain])).toBe(plain);
    }
  });

  it("picks the newest of otherwise equal printings and keeps the first on a full tie", () => {
    const older = printing({ released_at: "2019-05-03" });
    const newer = printing({ released_at: "2024-02-09" });
    const twin = printing({ released_at: "2024-02-09" });
    expect(choosePrinting([older, newer, twin])).toBe(newer);
  });
});

describe("isSameCard", () => {
  const faces = [{ name: "Delver of Secrets" }, { name: "Insectile Aberration" }];

  it("accepts another printing of the same card", () => {
    expect(isSameCard(beyond(), printing({ set: "cmm" }))).toBe(true);
  });

  it("rejects a different oracle id or name", () => {
    expect(isSameCard(beyond(), printing({ oracle_id: "oracle-2" }))).toBe(false);
    expect(isSameCard(beyond(), printing({ name: "Sol Talisman" }))).toBe(false);
    expect(isSameCard(beyond({ oracle_id: undefined }), printing({ oracle_id: undefined }))).toBe(false);
  });

  it("requires a double-faced card to keep its faces", () => {
    const dfc = beyond({ card_faces: faces, image_uris: undefined });
    expect(isSameCard(dfc, printing({ card_faces: faces, image_uris: undefined }))).toBe(true);
    expect(isSameCard(dfc, printing())).toBe(false);
  });

  it("rejects a two-sided reversible printing of a single-faced card", () => {
    expect(isSameCard(beyond(), printing({ card_faces: faces, image_uris: undefined }))).toBe(false);
  });
});
