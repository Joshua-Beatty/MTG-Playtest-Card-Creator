import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Card } from "scryfall-api";
import { chooseBestPrintings, choosePrinting, comparePrintings, isSameCard, isUniversesBeyond, needsBetterPrinting } from "./choosePrinting";
import client from "./client";

vi.mock("./client", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
// The client's generic method signatures hide the mock helpers, so name them directly.
const api = client as unknown as { get: Mock; post: Mock };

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

describe("chooseBestPrintings", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
  });

  const collection = (...cards: Card[]) => api.post.mockResolvedValue({ data: { data: cards } });
  const search = (...cards: Card[]) => api.get.mockResolvedValue({ data: { data: cards } });

  it("swaps an ordinary default for a preferred-set printing without searching", async () => {
    const signet = printing({ id: "frc", set: "frc", name: "Arcane Signet", released_at: "2026-10-02" });
    collection(printing({ id: "fdc", set: "fdc", name: "Arcane Signet", released_at: "2024-11-15" }));
    expect((await chooseBestPrintings([signet]))[0].id).toBe("fdc");
    expect(api.get).not.toHaveBeenCalled();
    // One request asks for the card in both preferred sets.
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1]).toEqual({
      identifiers: [{ name: "Arcane Signet", set: "cmm" }, { name: "Arcane Signet", set: "fdc" }],
    });
  });

  it("looks cards up in one batch and keeps their order", async () => {
    const a = printing({ id: "a", oracle_id: "o-a", name: "A" });
    const b = printing({ id: "b", oracle_id: "o-b", name: "B" });
    const c = printing({ id: "c", oracle_id: "o-c", name: "C // D" });
    collection(printing({ id: "b-cmm", oracle_id: "o-b", name: "B", set: "cmm" }));
    expect((await chooseBestPrintings([a, b, c])).map((x) => x.id)).toEqual(["a", "b-cmm", "c"]);
    expect(api.post).toHaveBeenCalledTimes(1);
    // A double-faced card is asked for by its front face.
    expect(api.post.mock.calls[0][1].identifiers).toContainEqual({ name: "C", set: "fdc" });
  });

  it("does not ask about a card that is already from a preferred set", async () => {
    const card = printing({ id: "cmm", set: "cmm" });
    expect((await chooseBestPrintings([card]))[0].id).toBe("cmm");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("ignores a preferred-set hit for a different card", async () => {
    collection(printing({ id: "other", oracle_id: "someone-else", set: "fdc" }));
    expect((await chooseBestPrintings([printing({ id: "mine" })]))[0].id).toBe("mine");
  });

  it("searches for in-universe printings when a Universes Beyond card has no preferred-set one", async () => {
    collection();
    search(printing({ id: "plain", set: "abc" }));
    expect((await chooseBestPrintings([beyond({ id: "ub" })]))[0].id).toBe("plain");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("skips that search when a preferred set already has a plain printing", async () => {
    collection(printing({ id: "fdc", set: "fdc" }));
    expect((await chooseBestPrintings([beyond({ id: "ub" })]))[0].id).toBe("fdc");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("still searches when the only preferred-set printing is a special treatment", async () => {
    collection(printing({ id: "cmm-borderless", set: "cmm", border_color: "borderless" }));
    search(printing({ id: "plain", set: "abc" }));
    expect((await chooseBestPrintings([beyond({ id: "ub" })]))[0].id).toBe("plain");
  });

  it("keeps the given printing when every request fails", async () => {
    api.post.mockRejectedValue(new Error("offline"));
    api.get.mockRejectedValue(new Error("offline"));
    expect((await chooseBestPrintings([beyond({ id: "ub" }), printing({ id: "ok" })])).map((x) => x.id)).toEqual(["ub", "ok"]);
  });

  it("reports how many searches are coming, then each finished request", async () => {
    collection();
    search();
    const onSearchCount = vi.fn();
    const onRequest = vi.fn();
    // One plain card, two Universes Beyond cards that each need a search.
    await chooseBestPrintings(
      [printing({ id: "a" }), beyond({ id: "b", oracle_id: "o-b" }), beyond({ id: "c", oracle_id: "o-c" })],
      { onSearchCount, onRequest },
    );
    expect(onSearchCount).toHaveBeenCalledTimes(1);
    expect(onSearchCount).toHaveBeenCalledWith(2);
    // One batched preferred-set lookup plus the two searches.
    expect(onRequest).toHaveBeenCalledTimes(3);
  });
});
