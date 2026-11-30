import chunk from "lodash/chunk";
import { Deck, DeckEntry, entryTemplateId } from "./types";
import { jsPDF } from "jspdf";
import templateCuts from "../Assets/TemplateCuts.png"
import { renderCard } from "../render/renderCard";
import { getTemplate } from "../render/templates";

/** Rendered cards are opt-in per card, so they always print at the highest quality the templates have. */
const RENDER_DPI = 800;

/** One card-sized slot on a page: either a rendered card or a Scryfall/uploaded image. */
type PrintItem =
    | { kind: "render", entry: DeckEntry, face: number }
    | { kind: "scan", url: string }

function scanUrls(card: DeckEntry): string[] {
    if (card.card?.card_faces?.[0]?.image_uris) {
        const front = card.card?.card_faces?.[0]?.image_uris?.large || "";
        const back = card.card?.card_faces?.[1]?.image_uris?.large || "";
        if (!card.faces) return [front, back];
        return [card.faces == "front" ? front : back];
    }
    return [card.card.image_uris?.large || ""];
}

/** The scan of one face, whatever the entry's own face selection is. */
function faceScanUrl(card: DeckEntry, face: number): string {
    return card.card?.card_faces?.[face]?.image_uris?.large || card.card.image_uris?.large || "";
}

async function printDeck(setLoading: (state: boolean) => unknown, deck: Deck, setProgress: (progress: number, total: number) => unknown) {
    setLoading(true);
    setProgress(0, 100);

    const toPrint: PrintItem[] = [];
    for (const card of deck) {
        for (let i = 0; i < card.count; i++) {
            const template = getTemplate(entryTemplateId(card));
            if (template) {
                // Double-faced templates print each chosen face as its own card.
                const faces = template.faces === 2 ? (card.faces ? [card.faces == "front" ? 0 : 1] : [0, 1]) : [0];
                toPrint.push(...faces.map((face): PrintItem => ({ kind: "render", entry: card, face })));
            } else
                toPrint.push(...scanUrls(card).map((url): PrintItem => ({ kind: "scan", url })));
        }
    }
    const itemsPerPage = chunk(toPrint, 9)

    // Copies of the same card share one embedded image, keyed by the alias.
    const rendered = new Map<string, string | null>();
    async function renderedImage(entry: DeckEntry, face: number): Promise<string | null> {
        const key = `${entry.uuid}-${face}`;
        if (!rendered.has(key)) {
            try {
                const canvas = await renderCard(
                    { card: entry.card, templateId: entryTemplateId(entry), customArt: entry.customArt, face },
                    { dpi: RENDER_DPI, trim: true },
                );
                rendered.set(key, canvas.toDataURL("image/jpeg", 0.92));
            } catch (error) {
                console.error(`Could not render ${entry.card.name}; printing its scan instead.`, error);
                rendered.set(key, null);
            }
        }
        return rendered.get(key) ?? null;
    }

    const doc = new jsPDF({ format: "letter", unit: "in" });
    const startingX = 0.5;
    const startingY = 0.25;
    let count = 0;
    for (const pageIndex in itemsPerPage) {
        const page = itemsPerPage[pageIndex]
        if (pageIndex != "0")
            doc.addPage();
        let x = startingX;
        let y = startingY;
        for (const item of page) {
            const image = item.kind === "render" ? await renderedImage(item.entry, item.face) : null;
            if (item.kind === "render" && image) {
                doc.addImage(image, "JPEG", x, y, 2.5, 3.5, `${item.entry.uuid}-${item.face}`)
            } else {
                // A face that failed to render falls back to that face's scan.
                const url = item.kind === "scan" ? item.url : faceScanUrl(item.entry, item.face);
                doc.addImage(await scanCanvas(url), "jpg", x, y, 2.5, 3.5)
            }
            x += 2.5;
            if (x > startingX + 2.5 * 3 - .1) {
                x = startingX;
                y += 3.5;
            }
            count++;
            setProgress(count, toPrint.length)
        }
        const data = await (await fetch(templateCuts)).blob()
        const image = new Uint8Array(await data.arrayBuffer());
        doc.addImage(image, "png", 0, 0, 8.5, 11)
    }

    doc.save("MTG-Print.pdf");
    setLoading(false);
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
