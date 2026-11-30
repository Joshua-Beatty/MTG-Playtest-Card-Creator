import { Card } from "scryfall-api";
import { SCAN_TEMPLATE_ID } from "../render/templates";

type DeckEntry = {
    card: Card,
    count: number,
    uuid: string,
    faces?: "front" | "back",
    /** Rendered template id. Unset means the card prints as its Scryfall scan (or uploaded image). */
    template?: string,
    /** Data URL of uploaded art, used by rendered templates instead of the Scryfall art. */
    customArt?: string,
}

type Deck = DeckEntry[]

/** The template an entry will be drawn with; the scan unless a rendered template was chosen. */
function entryTemplateId(entry: DeckEntry): string {
    return entry.template ?? SCAN_TEMPLATE_ID;
}

export { type Deck, type DeckEntry, entryTemplateId }
