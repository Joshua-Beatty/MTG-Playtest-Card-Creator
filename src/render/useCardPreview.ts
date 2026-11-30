import { useEffect, useState } from "react";
import type { Card } from "scryfall-api";
import { renderCard } from "./renderCard";
import { SCAN_TEMPLATE_ID } from "./templates";

const PREVIEW_DPI = 300;

const cache = new Map<string, Promise<string>>();
/** Renders run one at a time so a large deck does not freeze the page. */
let queue: Promise<unknown> = Promise.resolve();

function previewKey(card: Card, templateId: string, customArt: string | undefined, face: number): string {
  // Uploaded art has no id; its length plus its tail identifies it well enough for a cache key.
  const art = customArt ? `${customArt.length}:${customArt.slice(-32)}` : "";
  return `${card.id}|${templateId}|${face}|${art}`;
}

function renderPreview(card: Card, templateId: string, customArt: string | undefined, face: number): Promise<string> {
  const key = previewKey(card, templateId, customArt, face);
  let entry = cache.get(key);
  if (!entry) {
    entry = (queue = queue.catch(() => undefined).then(async () => {
      const canvas = await renderCard({ card, templateId, customArt, face }, { dpi: PREVIEW_DPI, trim: true });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("preview encoding failed");
      return URL.createObjectURL(blob);
    })) as Promise<string>;
    entry.catch(() => cache.delete(key));
    cache.set(key, entry);
  }
  return entry;
}

export interface CardPreview {
  /** Object URL of the rendered card, once ready. */
  url?: string;
  loading: boolean;
  failed: boolean;
}

/**
 * Renders a preview of one face of a card with the given template. Does nothing
 * for the scan "template" or when `enabled` is false.
 */
export function useCardPreview(
  card: Card,
  templateId: string,
  customArt?: string,
  face = 0,
  enabled = true,
): CardPreview {
  const [state, setState] = useState<CardPreview>({ loading: false, failed: false });
  const key = `${previewKey(card, templateId, customArt, face)}|${enabled}`;

  useEffect(() => {
    if (templateId === SCAN_TEMPLATE_ID || !enabled) {
      setState({ loading: false, failed: false });
      return;
    }
    let current = true;
    setState({ loading: true, failed: false });
    renderPreview(card, templateId, customArt, face).then(
      (url) => current && setState({ url, loading: false, failed: false }),
      () => current && setState({ loading: false, failed: true }),
    );
    return () => {
      current = false;
    };
    // `key` captures everything the render depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}
