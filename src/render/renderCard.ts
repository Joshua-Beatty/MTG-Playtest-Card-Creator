import type { Card } from "scryfall-api";
import { loadFonts, loadLayer, loadManifest, loadRemoteImage, type AssetQuality } from "./assets";
import { getTemplate } from "./templates";
import { toRenderCard } from "./types";

export interface RenderRequest {
  card: Card;
  templateId: string;
  /** Which face to draw, for templates that draw more than one. */
  face?: number;
  /** Data URL of user-supplied art; replaces the Scryfall art crop on the front face. */
  customArt?: string;
}

export interface RenderOptions {
  /** Output resolution. Template layers are exported at 800 for print. */
  dpi: number;
  /** Cut the print bleed off, leaving exactly the 2.5 x 3.5 inch card. */
  trim?: boolean;
}

/** Above this the small on-screen layer set would look soft, so the print set is used. */
const PREVIEW_MAX_DPI = 300;

/** Renders one card face to a canvas with the requested template. */
export async function renderCard(request: RenderRequest, options: RenderOptions): Promise<HTMLCanvasElement> {
  const template = getTemplate(request.templateId);
  if (!template) throw new Error(`unknown template: ${request.templateId}`);

  const quality: AssetQuality = options.dpi <= PREVIEW_MAX_DPI ? "preview" : "print";
  const face = request.face ?? 0;
  const card = toRenderCard(request.card, { face, art: face === 0 ? request.customArt : undefined });
  const [art] = await Promise.all([
    // A missing or blocked art image should not stop the card from rendering.
    card.artUrl ? loadRemoteImage(card.artUrl).catch(() => null) : null,
    loadFonts(),
  ]);

  const scale = options.dpi / template.design.dpi;
  const area = options.trim ? template.trim : { x: 0, y: 0, w: template.design.width, h: template.design.height };
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(area.w * scale);
  canvas.height = Math.round(area.h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("could not create a 2D canvas context");
  ctx.scale(scale, scale);
  ctx.translate(-area.x, -area.y);

  await template.render({
    ctx,
    card,
    art,
    layer: (assets, group, name) => loadLayer(assets, quality, group, name),
    manifest: loadManifest,
  });
  return canvas;
}
