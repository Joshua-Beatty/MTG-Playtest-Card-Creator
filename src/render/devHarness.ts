/**
 * Development harness behind /render-test.html: renders one card and shows it
 * beside its Scryfall scan. Exposes the result on `window` for the compare script.
 */
import type { Card } from "scryfall-api";
import { renderCard } from "./renderCard";
import { templatesFor } from "./templates";

declare global {
  interface Window {
    __render?: { done: boolean; error?: string; template?: string; scan?: string };
  }
}

async function run() {
  const params = new URLSearchParams(location.search);
  const name = params.get("name") ?? "Lightning Bolt";
  const set = params.get("set");
  const dpi = Number(params.get("dpi") ?? 300);
  const query = new URLSearchParams({ exact: name });
  if (set) query.set("set", set);

  const response = await fetch(`https://api.scryfall.com/cards/named?${query}`);
  if (!response.ok) throw new Error(`card not found: ${name}`);
  const card = (await response.json()) as Card;

  const templateId = params.get("template") ?? templatesFor(card)[0]?.id;
  if (!templateId) throw new Error(`no template supports ${card.name} (${card.layout})`);

  const face = Number(params.get("face") ?? 0);
  const canvas = await renderCard({ card, templateId, face }, { dpi, trim: params.get("trim") !== "0" });
  document.body.append(canvas);
  const scan = card.image_uris?.png ?? card.card_faces?.[face]?.image_uris?.png;
  if (scan) {
    const image = new Image();
    image.src = scan;
    document.body.append(image);
  }
  window.__render = { done: true, template: templateId, scan };
}

window.__render = { done: false };
run().catch((error) => {
  window.__render = { done: true, error: String(error?.message ?? error) };
  document.body.append(String(error));
});
