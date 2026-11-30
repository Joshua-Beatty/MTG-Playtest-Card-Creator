import type { Card } from "scryfall-api";
import { adventureTemplate } from "./adventure";
import { doubleFacedTemplate, m15Template } from "./m15";
import { planeswalkerTemplate } from "./planeswalker";
import { verticalTemplate } from "./vertical";
import type { CardTemplate } from "./types";

/**
 * Not a rendered template: the card's Scryfall scan (or an uploaded card image) used as-is.
 * This is every card's default; rendered templates are chosen per card.
 */
export const SCAN_TEMPLATE_ID = "scan";

/** Every rendered template, in the order the picker lists them. New templates go here. */
export const templates: CardTemplate[] = [
  m15Template,
  doubleFacedTemplate,
  planeswalkerTemplate,
  verticalTemplate,
  adventureTemplate,
];

export function getTemplate(id: string | undefined): CardTemplate | undefined {
  return templates.find((t) => t.id === id);
}

/** Templates able to draw this card. */
export function templatesFor(card: Card): CardTemplate[] {
  return templates.filter((t) => t.supports(card));
}

export type { CardTemplate } from "./types";
