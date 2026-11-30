import type { Card } from "scryfall-api";
import type { LoadedLayer, TemplateManifest } from "../assets";
import type { Box, Ctx } from "../draw";
import type { RenderCard } from "../types";

/** What a template gets handed for one render. The context is already scaled to design pixels. */
export interface TemplateContext {
  ctx: Ctx;
  card: RenderCard;
  art: CanvasImageSource | null;
  /**
   * Loads one exported frame layer at the quality this render needs. `assets` is a
   * folder under public/templates/; templates can borrow layers from one another.
   */
  layer(assets: string, group: string, name: string): Promise<LoadedLayer>;
  manifest(assets: string): Promise<TemplateManifest>;
}

/**
 * A card frame. To add one: export its PSD with scripts/export-template.mjs,
 * implement this interface, and add it to the list in ./index.ts.
 */
export interface CardTemplate {
  id: string;
  label: string;
  /** Whether this template can draw the given Scryfall card. */
  supports(card: Card): boolean;
  /** How many faces of the card it draws (2 for double-faced cards). */
  faces: number;
  /** The design canvas: pixel size and the DPI those pixels represent. */
  design: { width: number; height: number; dpi: number };
  /** The finished card within the design canvas; everything outside it is print bleed. */
  trim: Box;
  render(context: TemplateContext): Promise<void>;
}

/** Design canvases shared by the exported templates. */
export const DESIGN_1200 = {
  design: { width: 3264, height: 4440, dpi: 1200 },
  trim: { x: 132, y: 120, w: 3000, h: 4200 },
};
export const DESIGN_800 = {
  design: { width: 2176, height: 2960, dpi: 800 },
  trim: { x: 88, y: 80, w: 2000, h: 2800 },
};
