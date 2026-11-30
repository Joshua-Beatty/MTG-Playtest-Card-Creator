import chunk from "lodash/chunk";
import { Deck, DeckEntry, entryTemplateId } from "./types";
import { jsPDF } from "jspdf";
import templateCuts from "../Assets/TemplateCuts.png"
import { renderCard } from "../render/renderCard";
import { getTemplate } from "../render/templates";

/**
 * How cards with two physical faces are laid out:
 * - "inline": front and back next to each other, to be cut out and sleeved together.
 * - "duplex-long" / "duplex-short": on their own sheets, fronts on one side and backs
 *   mirrored on the other, for a printer that flips the paper on its long or short edge.
 */
export type DfcMode = "inline" | "duplex-long" | "duplex-short";

export interface PrintOptions {
    /** Extend each card's edge colour past the cut line so an off-centre cut shows no white. */
    bleed: boolean,
    dfc: DfcMode,
}

export const defaultPrintOptions: PrintOptions = { bleed: true, dfc: "inline" };

/** Rendered cards are opt-in per card, so they always print at the highest quality the templates have. */
const RENDER_DPI = 800;
/** A quarter of a centimetre, in inches. */
const BLEED_INCHES = 0.25 / 2.54;

/** Letter page with a 3x3 grid of cards, centred. The cut-mark overlay is drawn for exactly this grid. */
const COLS = 3;
const ROWS = 3;
const CARD_W = 2.5;
const CARD_H = 3.5;
const START_X = 0.5;
const START_Y = 0.25;
const PER_PAGE = COLS * ROWS;

/** One card-sized image: either a rendered card face or a Scryfall/uploaded image. */
type PrintItem =
    | { kind: "render", entry: DeckEntry, face: number }
    | { kind: "scan", url: string }

/** What goes in one grid position. `rotated` turns the card upside down. */
interface Slot { item: PrintItem, rotated?: boolean }
/** A page is its grid positions in reading order; empty positions are null. */
type Page = (Slot | null)[]

const isDoubleFaced = (card: DeckEntry) => !!card.card?.card_faces?.[0]?.image_uris;

/** The scan of one face, whatever the entry's own face selection is. */
function faceScanUrl(card: DeckEntry, face: number): string {
    return card.card?.card_faces?.[face]?.image_uris?.large || card.card.image_uris?.large || "";
}

/** The images one copy of a deck entry prints as: one, or front and back. */
function itemsFor(card: DeckEntry): PrintItem[] {
    const template = getTemplate(entryTemplateId(card));
    const twoFaces = template ? template.faces === 2 : isDoubleFaced(card);
    const faces = twoFaces ? (card.faces ? [card.faces == "front" ? 0 : 1] : [0, 1]) : [0];
    return faces.map((face): PrintItem => template
        ? { kind: "render", entry: card, face }
        : { kind: "scan", url: faceScanUrl(card, face) });
}

const toPage = (slots: (Slot | null)[]): Page =>
    Array.from({ length: PER_PAGE }, (_, i) => slots[i] ?? null);

/**
 * Where a card's back goes so it lands behind its front once the sheet is turned over.
 * Flipping on the long edge mirrors the columns. Flipping on the short edge mirrors the
 * rows instead, and the card is turned upside down so it still reads correctly when the
 * cut-out card is turned over sideways.
 */
export function backPosition(index: number, mode: DfcMode): { index: number, rotated: boolean } {
    const row = Math.floor(index / COLS);
    const col = index % COLS;
    if (mode === "duplex-short") return { index: (ROWS - 1 - row) * COLS + col, rotated: true };
    return { index: row * COLS + (COLS - 1 - col), rotated: false };
}

/** Lays the deck out into pages. Duplex sheets come first so fronts are always odd pages. */
export function layoutPages(deck: Deck, dfc: DfcMode): Page[] {
    const singles: Slot[] = [];
    const pairs: [PrintItem, PrintItem][] = [];
    for (const card of deck) {
        for (let i = 0; i < card.count; i++) {
            const items = itemsFor(card);
            if (dfc !== "inline" && items.length === 2)
                pairs.push([items[0], items[1]]);
            else
                singles.push(...items.map((item) => ({ item })));
        }
    }

    const pages: Page[] = [];
    for (const group of chunk(pairs, PER_PAGE)) {
        const backs: (Slot | null)[] = Array(PER_PAGE).fill(null);
        group.forEach(([, back], i) => {
            const { index, rotated } = backPosition(i, dfc);
            backs[index] = { item: back, rotated };
        });
        pages.push(toPage(group.map(([front]) => ({ item: front }))), toPage(backs));
    }
    for (const group of chunk(singles, PER_PAGE)) pages.push(toPage(group));
    return pages;
}

async function printDeck(setLoading: (state: boolean) => unknown, deck: Deck, setProgress: (progress: number, total: number) => unknown, options: PrintOptions = defaultPrintOptions) {
    setLoading(true);
    setProgress(0, 100);

    const pages = layoutPages(deck, options.dfc);
    const total = pages.reduce((n, page) => n + page.filter(Boolean).length, 0);

    // Each distinct image is prepared once and embedded once; copies reuse it through its alias.
    const prepared = new Map<string, Promise<{ data: string, bleed: number }>>();
    function imageFor(slot: Slot) {
        const { item } = slot;
        const key = (item.kind === "render" ? `${item.entry.uuid}-${item.face}` : item.url) + (slot.rotated ? "|r" : "");
        let image = prepared.get(key);
        if (!image) {
            image = (async () => {
                let canvas = await cardCanvas(item);
                // Bleed in pixels, and the size it actually comes to at this image's resolution.
                const pixels = options.bleed ? Math.round(canvas.width / CARD_W * BLEED_INCHES) : 0;
                const bleed = pixels * CARD_W / canvas.width;
                if (pixels) canvas = addBleed(canvas, pixels);
                if (slot.rotated) canvas = rotateHalfTurn(canvas);
                return { data: canvas.toDataURL("image/jpeg", 0.92), bleed };
            })();
            prepared.set(key, image);
        }
        return image.then((result) => ({ ...result, key }));
    }

    const doc = new jsPDF({ format: "letter", unit: "in" });
    const cuts = new Uint8Array(await (await fetch(templateCuts)).arrayBuffer());
    let count = 0;
    for (const [pageIndex, page] of pages.entries()) {
        if (pageIndex > 0)
            doc.addPage();
        for (const [index, slot] of page.entries()) {
            if (!slot) continue;
            const row = Math.floor(index / COLS);
            const col = index % COLS;
            const x = START_X + col * CARD_W;
            const y = START_Y + row * CARD_H;
            const { data, bleed, key } = await imageFor(slot);

            if (bleed) {
                // Bleed only spills where there is no neighbouring card to spill onto:
                // past the outside of the grid, and into empty positions on a part-filled page.
                const free = (r: number, c: number) => r < 0 || r >= ROWS || c < 0 || c >= COLS || !page[r * COLS + c];
                const left = free(row, col - 1) ? bleed : 0;
                const right = free(row, col + 1) ? bleed : 0;
                const top = free(row - 1, col) ? bleed : 0;
                const bottom = free(row + 1, col) ? bleed : 0;
                doc.saveGraphicsState();
                doc.rect(x - left, y - top, CARD_W + left + right, CARD_H + top + bottom, null);
                doc.clip();
                doc.discardPath();
                doc.addImage(data, "JPEG", x - bleed, y - bleed, CARD_W + bleed * 2, CARD_H + bleed * 2, key)
                doc.restoreGraphicsState();
            } else {
                doc.addImage(data, "JPEG", x, y, CARD_W, CARD_H, key)
            }
            count++;
            setProgress(count, total)
        }
        doc.addImage(cuts, "png", 0, 0, 8.5, 11, "cuts")
    }

    doc.save("MTG-Print.pdf");
    setLoading(false);
}

/** The card image at exactly card size, with no bleed. */
async function cardCanvas(item: PrintItem): Promise<HTMLCanvasElement> {
    if (item.kind === "scan") return scanCanvas(item.url);
    try {
        return await renderCard(
            { card: item.entry.card, templateId: entryTemplateId(item.entry), customArt: item.entry.customArt, face: item.face },
            { dpi: RENDER_DPI, trim: true },
        );
    } catch (error) {
        console.error(`Could not render ${item.entry.card.name}; printing its scan instead.`, error);
        return scanCanvas(faceScanUrl(item.entry, item.face));
    }
}

/**
 * Surrounds a card with `pixels` of bleed by smearing its outermost pixels outward:
 * each edge row or column is stretched straight out, and each corner pixel fills its corner.
 */
export function addBleed(source: HTMLCanvasElement, pixels: number): HTMLCanvasElement {
    const { width: w, height: h } = source;
    const canvas = document.createElement("canvas");
    canvas.width = w + pixels * 2;
    canvas.height = h + pixels * 2;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.imageSmoothingEnabled = false;
    // Sample just inside the edge: the very last row of a scan is often a blend with whatever lay beyond it.
    const inset = Math.min(2, Math.floor(Math.min(w, h) / 4));
    const far = { x: w - 1 - inset, y: h - 1 - inset };
    const p = pixels;

    ctx.drawImage(source, inset, 0, 1, h, 0, p, p, h);          // left
    ctx.drawImage(source, far.x, 0, 1, h, p + w, p, p, h);      // right
    ctx.drawImage(source, 0, inset, w, 1, p, 0, w, p);          // top
    ctx.drawImage(source, 0, far.y, w, 1, p, p + h, w, p);      // bottom
    ctx.drawImage(source, inset, inset, 1, 1, 0, 0, p, p);      // corners
    ctx.drawImage(source, far.x, inset, 1, 1, p + w, 0, p, p);
    ctx.drawImage(source, inset, far.y, 1, 1, 0, p + h, p, p);
    ctx.drawImage(source, far.x, far.y, 1, 1, p + w, p + h, p, p);
    ctx.drawImage(source, p, p);
    return canvas;
}

function rotateHalfTurn(source: HTMLCanvasElement): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.translate(canvas.width, canvas.height);
    ctx.rotate(Math.PI);
    ctx.drawImage(source, 0, 0);
    return canvas;
}

/** Draws a card scan and squares off its rounded corners with the border colour. */
async function scanCanvas(url: string): Promise<HTMLCanvasElement> {
    const data = await (await fetch(url)).blob()
    const canvas = document.createElement("canvas")
    canvas.width = 672;
    canvas.height = 936;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

    const imageBitmap = await createImageBitmap(data)
    ctx.drawImage(imageBitmap, 0, 0, 672, 936)
    ctx.fillStyle = "#fff"

    drawTriangle([18, 13], [[0, 0], [24, 0], [0, 24]], ctx);
    drawTriangle([652, 9], [[646, 0], [672, 25], [672, 0]], ctx);
    drawTriangle([11, 918], [[0, 911], [26, 936], [0, 936]], ctx);
    drawTriangle([653, 926], [[646, 936], [672, 936], [672, 911]], ctx);
    return canvas;
}

function drawTriangle(colorPoint: [number, number], path: [number, number][], ctx: CanvasRenderingContext2D) {
    const pixelColor = ctx.getImageData(
        colorPoint[0],
        colorPoint[1],
        1,
        1
    ).data;
    ctx.fillStyle = convertArrayToRGB(pixelColor)
    ctx.beginPath();
    ctx.moveTo(path[0][0], path[0][1]);
    ctx.lineTo(path[1][0], path[1][1]);
    ctx.lineTo(path[2][0], path[2][1]);
    ctx.closePath();
    ctx.fill();
}

function convertArrayToRGB(data: Uint8ClampedArray): string {
    return `rgb(${data[0]},${data[1]},${data[2]})`;
}


export default printDeck;
