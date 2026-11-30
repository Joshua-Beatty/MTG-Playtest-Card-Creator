import type { Card } from "scryfall-api";
import { typographic } from "./text/rulesText";

export type ManaColor = "W" | "U" | "B" | "R" | "G";

/** The text and colours of one card face. */
export interface FaceData {
  name: string;
  manaCost: string;
  typeLine: string;
  oracleText: string;
  flavorText: string;
  power?: string;
  toughness?: string;
  /** Starting loyalty, for planeswalkers. */
  loyalty?: string;
  colors: ManaColor[];
  colorIndicator: ManaColor[];
  producedMana: ManaColor[];
}

/** Everything a template needs to draw one card face, independent of where the data came from. */
export interface RenderCard extends FaceData {
  artist: string;
  set: string;
  collectorNumber: string;
  rarity: string;
  lang: string;
  /** URL (or data URL) of the art to place in the art frame. */
  artUrl?: string;
  /** Scryfall layout name ("normal", "transform", "saga", ...). */
  layout: string;
  /** Scryfall frame effects, e.g. which transform icon a double-faced card uses. */
  frameEffects: string[];
  /** Which side this is on a double-faced card. */
  side?: "front" | "back";
  /** The other side of a double-faced card, or the second half of an adventure card. */
  other?: FaceData;
}

const WUBRG: ManaColor[] = ["W", "U", "B", "R", "G"];

/** Keeps only real colours and puts them in WUBRG order. */
export function orderColors(colors: readonly string[] | undefined | null): ManaColor[] {
  const set = new Set(colors ?? []);
  return WUBRG.filter((c) => set.has(c));
}

/** Colours of mana a land face makes, read from its rules text. */
export function manaFromText(oracleText: string): ManaColor[] {
  const found = new Set<string>();
  for (const sentence of oracleText.match(/\badd\b[^.\n]*/gi) ?? []) {
    if (/any (one )?(color|type)|any combination/i.test(sentence)) return [...WUBRG];
    for (const symbol of sentence.match(/\{[^}]+\}/g) ?? []) {
      for (const c of symbol) if (WUBRG.includes(c as ManaColor)) found.add(c);
    }
  }
  return orderColors([...found]);
}

/** The fields Scryfall repeats on a card and on each of its faces. */
interface FaceSource {
  name?: string;
  mana_cost?: string | null;
  type_line?: string | null;
  oracle_text?: string | null;
  flavor_text?: string | null;
  power?: string | null;
  toughness?: string | null;
  loyalty?: string | null;
  colors?: string[] | null;
  color_indicator?: string[] | null;
  artist?: string | null;
  image_uris?: { art_crop?: string } | null;
}

function toFaceData(source: FaceSource, card: Card, perFace: boolean): FaceData {
  const oracleText = source.oracle_text ?? "";
  // Scryfall returns produced_mana (card-wide only), but the scryfall-api typings omit it.
  const produced = (card as Card & { produced_mana?: string[] }).produced_mana;
  return {
    name: typographic(source.name ?? ""),
    manaCost: source.mana_cost ?? "",
    typeLine: typographic(source.type_line ?? ""),
    oracleText: typographic(oracleText),
    flavorText: typographic(source.flavor_text ?? ""),
    power: source.power ?? undefined,
    toughness: source.toughness ?? undefined,
    loyalty: source.loyalty ?? undefined,
    colors: orderColors(source.colors ?? card.colors),
    colorIndicator: orderColors(source.color_indicator),
    producedMana: perFace ? manaFromText(oracleText) : orderColors(produced),
  };
}

export interface RenderCardOptions {
  /** Index into `card_faces` for multi-faced cards; 0 when omitted. */
  face?: number;
  /** Replaces the Scryfall art (and drops the artist credit). */
  art?: string;
}

/** Builds the render model from a Scryfall card object. */
export function toRenderCard(card: Card, options: RenderCardOptions = {}): RenderCard {
  const faces = (card.card_faces ?? []) as FaceSource[];
  const index = options.face ?? 0;
  const source: FaceSource = faces[index] ?? (card as FaceSource);
  const otherSource = faces.length === 2 ? faces[1 - index] : undefined;
  // Double-faced cards carry art and colours per face; adventure-style cards share one image.
  const twoSided = !card.image_uris && faces.length === 2;
  const artist = source.artist ?? card.artist ?? "";
  const artUrl = source.image_uris?.art_crop ?? card.image_uris?.art_crop;

  return {
    ...toFaceData(source, card, twoSided),
    artist: options.art ? "" : artist,
    set: (card.set ?? "").toUpperCase(),
    collectorNumber: card.collector_number ?? "",
    rarity: card.rarity ?? "common",
    lang: (card.lang ?? "en").toUpperCase(),
    artUrl: options.art ?? artUrl,
    layout: card.layout ?? "normal",
    frameEffects: card.frame_effects ?? [],
    side: twoSided ? (index === 0 ? "front" : "back") : undefined,
    other: otherSource ? toFaceData(otherSource, card, twoSided) : undefined,
  };
}
