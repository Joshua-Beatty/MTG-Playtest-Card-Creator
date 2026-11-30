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
export const PREFERRED_SETS = ["cmm", "fdc"];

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

/** True when a printing has every quality we rank on, so no other printing could beat it. */
function isIdeal(card: Card): boolean {
  return qualities(card).every(Boolean);
}

/** How many name-and-set lookups Scryfall accepts in one collection request. */
export const COLLECTION_LIMIT = 75;

/** Hooks for showing progress. Each request takes about the same time, so requests are the unit. */
export interface PrintingProgress {
  /** Called once, as soon as it is known how many per-card searches will be needed. */
  onSearchCount?: (count: number) => void;
  /** Called after each request finishes, whether or not it succeeded: a batched lookup or one card's search. */
  onRequest?: (kind: "lookup" | "search") => void;
}

/**
 * Fetches each card's printing in the preferred sets, where one exists. Batched through the
 * collection endpoint, so a whole decklist costs a request or two rather than one per card.
 */
async function preferredSetPrintings(cards: readonly Card[], onRequest?: PrintingProgress["onRequest"]): Promise<Card[]> {
  const identifiers = cards
    .filter((card) => !!card.oracle_id && !PREFERRED_SETS.includes(card.set))
    // The collection endpoint matches a double-faced card by its front face's name.
    .flatMap((card) => PREFERRED_SETS.map((set) => ({ name: card.name.split(" // ")[0], set })));
  const found: Card[] = [];
  for (let i = 0; i < identifiers.length; i += COLLECTION_LIMIT) {
    try {
      const { data } = await client.post("/cards/collection", { identifiers: identifiers.slice(i, i + COLLECTION_LIMIT) });
      found.push(...((data?.data ?? []) as Card[]));
    } catch {
      // Without these the cards simply keep the printing they would have had anyway.
    }
    onRequest?.("lookup");
  }
  return found;
}

/** The newest in-universe printings of one card; empty when it has none or the request fails. */
async function inUniversePrintings(card: Card): Promise<Card[]> {
  try {
    // Newest first, so the one page we read holds the most relevant printings even for basic lands.
    const query = `oracleid:${card.oracle_id} not:universesbeyond`;
    const { data } = await client.get(
      `/cards/search?unique=prints&include_extras=true&order=released&dir=desc&q=${encodeURIComponent(query)}`,
    );
    return (data?.data ?? []) as Card[];
  } catch {
    // A 404 here just means the card has no in-universe printing.
    return [];
  }
}

/**
 * Returns the printing to use for each card as first returned by Scryfall, in the same order.
 * Every card is checked against the preferred sets in one batched request. A card whose given
 * printing is Universes Beyond is also searched for in-universe printings, unless a preferred
 * set already supplied one that nothing could beat. A card always falls back to the printing given.
 */
export async function chooseBestPrintings(cards: readonly Card[], progress: PrintingProgress = {}): Promise<Card[]> {
  const preferred = await preferredSetPrintings(cards, progress.onRequest);
  const candidates = cards.map((card) => (card.oracle_id ? preferred.filter((x) => isSameCard(card, x)) : []));
  const needsSearch = cards.map(
    (card, i) => !!card.oracle_id && needsBetterPrinting(card) && !candidates[i].some(isIdeal),
  );
  progress.onSearchCount?.(needsSearch.filter(Boolean).length);

  return Promise.all(
    cards.map(async (card, i) => {
      if (needsSearch[i]) {
        candidates[i].push(...(await inUniversePrintings(card)).filter((x) => isSameCard(card, x)));
        progress.onRequest?.("search");
      }
      // The original goes first so it wins any tie.
      return choosePrinting([card, ...candidates[i]]) ?? card;
    }),
  );
}

/** `chooseBestPrintings` for a single card. */
export async function chooseBestPrinting(card: Card): Promise<Card> {
  return (await chooseBestPrintings([card]))[0];
}
