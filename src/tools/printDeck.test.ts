import { describe, expect, it } from "vitest";
import type { Card } from "scryfall-api";
import { backPosition, layoutPages } from "./printDeck";
import type { Deck } from "./types";

const single = (name: string, count = 1): Deck[number] => ({
  uuid: name,
  count,
  card: { name, image_uris: { large: `${name}.jpg` } } as unknown as Card,
});

const doubleFaced = (name: string, count = 1, faces?: "front" | "back"): Deck[number] => ({
  uuid: name,
  count,
  faces,
  card: {
    name,
    card_faces: [{ image_uris: { large: `${name}-front.jpg` } }, { image_uris: { large: `${name}-back.jpg` } }],
  } as unknown as Card,
});

/** The scan URL in each grid position, with "~" marking a card that is turned upside down. */
const urls = (page: ReturnType<typeof layoutPages>[number]) =>
  page.map((slot) => (slot && slot.item.kind === "scan" ? slot.item.url + (slot.rotated ? "~" : "") : null));

describe("back positions", () => {
  it("mirrors columns for a long-edge flip and keeps cards upright", () => {
    // 0 1 2      2 1 0
    // 3 4 5  ->  5 4 3
    // 6 7 8      8 7 6
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => backPosition(i, "duplex-long").index)).toEqual([2, 1, 0, 5, 4, 3, 8, 7, 6]);
    expect(backPosition(0, "duplex-long").rotated).toBe(false);
  });

  it("mirrors rows for a short-edge flip and turns cards upside down", () => {
    // 0 1 2      6 7 8
    // 3 4 5  ->  3 4 5
    // 6 7 8      0 1 2
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => backPosition(i, "duplex-short").index)).toEqual([6, 7, 8, 3, 4, 5, 0, 1, 2]);
    expect(backPosition(0, "duplex-short").rotated).toBe(true);
  });
});

describe("page layout", () => {
  it("puts both faces next to each other by default", () => {
    const pages = layoutPages([single("a"), doubleFaced("d"), single("b")], "inline");
    expect(pages).toHaveLength(1);
    expect(urls(pages[0])).toEqual(["a.jpg", "d-front.jpg", "d-back.jpg", "b.jpg", null, null, null, null, null]);
  });

  it("starts a new page after nine cards", () => {
    const pages = layoutPages([single("a", 11)], "inline");
    expect(pages.map((p) => p.filter(Boolean).length)).toEqual([9, 2]);
  });

  it("moves double-faced cards onto their own front and back pages, ahead of the rest", () => {
    const pages = layoutPages([single("a"), doubleFaced("d"), doubleFaced("e"), single("b")], "duplex-long");
    expect(pages).toHaveLength(3);
    expect(urls(pages[0])).toEqual(["d-front.jpg", "e-front.jpg", null, null, null, null, null, null, null]);
    // Backs sit in the mirrored columns so they land behind their fronts.
    expect(urls(pages[1])).toEqual([null, "e-back.jpg", "d-back.jpg", null, null, null, null, null, null]);
    expect(urls(pages[2])).toEqual(["a.jpg", "b.jpg", null, null, null, null, null, null, null]);
  });

  it("mirrors rows and rotates backs for a short-edge flip", () => {
    const pages = layoutPages([doubleFaced("d"), doubleFaced("e")], "duplex-short");
    expect(urls(pages[1])).toEqual([null, null, null, null, null, null, "d-back.jpg~", "e-back.jpg~", null]);
  });

  it("gives each copy of a double-faced card its own front and back", () => {
    const pages = layoutPages([doubleFaced("d", 10)], "duplex-long");
    expect(pages.map((p) => p.filter(Boolean).length)).toEqual([9, 9, 1, 1]);
  });

  it("keeps a double-faced card printed one-sided with the ordinary cards", () => {
    const pages = layoutPages([doubleFaced("d", 1, "back"), single("a")], "duplex-long");
    expect(pages).toHaveLength(1);
    expect(urls(pages[0]).slice(0, 2)).toEqual(["d-back.jpg", "a.jpg"]);
  });
});
