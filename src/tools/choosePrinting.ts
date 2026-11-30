import type { Card } from "scryfall-api";
import client from "./client";

/** Fields Scryfall really returns that the scryfall-api typings omit or type too narrowly. */
type Printing = Omit<Card, "promo_types" | "frame" | "frame_effects"> & {
  promo_types?: string[];
  security_stamp?: string;
  frame?: string;
  frame_effects?: string[];
};

// Frame effects that make a printing look unlike an ordinary card. Others ("legendary", the
// double-faced icons, ...) are part of the normal frame.
const SPECIAL_TREATMENTS = ["showcase", "extendedart", "inverted", "etched", "fullart", "shatteredglass", "textured"];

/**
 * Sets whose printings are preferred once everything else is equal: Commander Masters and
 * Foundations Commander, which reprint Commander staples in the plain modern frame.
 */
const PREFERRED_SETS = ["cmm", "fdc"];

/**
 * True for crossover ("Universes Beyond") printings. Scryfall marks every one of them with the
 * `universesbeyond` promo type; the triangle stamp only appears on some (rares of older products).
 */
export function isUniversesBeyond(card: Card): boolean {
  const printing = card as Printing;
  return (printing.promo_types ?? []).includes("universesbeyond") || printing.security_stamp === "triangle";
}

/** Whether the printing Scryfall gave us is worth an extra request to replace. */
export function needsBetterPrinting(card: Card): boolean {
  return isUniversesBeyond(card);
}

/**
 * True when `candidate` is another printing of `original` with the same shape, so swapping it in
 * cannot change which card it is or how its faces are laid out. This rejects, for example, the
 * two-sided "reversible" printings of a single-faced card.
 */
export function isSameCard(original: Card, candidate: Card): boolean {
  return (
    !!original.oracle_id &&
    candidate.oracle_id === original.oracle_id &&
    candidate.name === original.name &&
    (candidate.card_faces?.length ?? 0) === (original.card_faces?.length ?? 0) &&
    !candidate.image_uris === !original.image_uris
  );
}

/**
 * Preferences in order of importance; each entry is true when the printing has the wanted quality.
 * In-universe comes first. Then a real, readable card (paper, English, high-resolution scan),
 * then how ordinary it looks (no special treatment, modern frame, black border, not a promo),
 * and last whether it comes from one of the preferred sets.
 */
function qualities(card: Card): boolean[] {
  const printing = card as Printing;
  const effects = printing.frame_effects ?? [];
  return [
    !isUniversesBeyond(card),
    printing.games ? (printing.games as string[]).includes("paper") : !printing.digital,
    (printing.lang ?? "en") === "en",
    printing.highres_image !== false,
    !printing.full_art && !printing.textless && !printing.oversized && !effects.some((e) => SPECIAL_TREATMENTS.includes(e)),
    printing.frame === "2015",
    printing.border_color === "black",
    !printing.promo,
    PREFERRED_SETS.includes(printing.set),
  ];
}

/** Negative when `a` is the better default printing, positive when `b` is, 0 when equal. */
export function comparePrintings(a: Card, b: Card): number {
  const qa = qualities(a);
  const qb = qualities(b);
  for (let i = 0; i < qa.length; i++) {
    if (qa[i] !== qb[i]) return qa[i] ? -1 : 1;
  }
  // ISO dates, so string order is date order; newest first.
  return (b.released_at ?? "").localeCompare(a.released_at ?? "");
}

/**
 * Picks the best default from printings of one card. Ties keep the earliest in the list.
 * Returns undefined for an empty list.
 */
export function choosePrinting(printings: readonly Card[]): Card | undefined {
  let best: Card | undefined;
  for (const printing of printings) {
    if (!best || comparePrintings(printing, best) < 0) best = printing;
  }
  return best;
}

/**
 * Returns the printing to use for a card as first returned by Scryfall. Only asks Scryfall for
 * the other printings when the given one is undesirable, and falls back to the given card when
 * there is nothing better or the request fails (a 404 here just means no in-universe printing).
 */
export async function chooseBestPrinting(card: Card): Promise<Card> {
  try {
    if (!needsBetterPrinting(card) || !card.oracle_id) return card;
    // Newest first, so the one page we read holds the most relevant printings even for basic lands.
    const query = `oracleid:${card.oracle_id} not:universesbeyond`;
    const { data } = await client.get(
      `/cards/search?unique=prints&include_extras=true&order=released&dir=desc&q=${encodeURIComponent(query)}`,
    );
    const others = ((data?.data ?? []) as Card[]).filter((x) => isSameCard(card, x));
    // The original goes first so it wins any tie.
    return choosePrinting([card, ...others]) ?? card;
  } catch {
    return card;
  }
}
