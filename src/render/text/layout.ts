import type { Inline, Paragraph } from "./rulesText";

/**
 * Line breaking and shrink-to-fit for the rules box.
 *
 * Pure geometry: widths come from an injected `Measurer`, so this runs the
 * same in the browser (canvas metrics) and in unit tests (fake metrics).
 */
export interface Measurer {
  text(text: string, italic: boolean, size: number): number;
  symbol(symbol: string, size: number): number;
}

export type Atom =
  | { kind: "text"; text: string; italic: boolean; x: number; width: number }
  | { kind: "symbol"; symbol: string; x: number; width: number };

export interface Line {
  atoms: Atom[];
  width: number;
  /** Baseline, measured down from the top of the text block. */
  baseline: number;
  paragraph: number;
  flavor: boolean;
}

export interface TextBlock {
  size: number;
  lines: Line[];
  /** Top of the first line's ascenders to the bottom of the last line's descenders. */
  height: number;
  /** Vertical centre of the rules/flavour gap, when there is one. */
  dividerY: number | null;
}

export interface LayoutMetrics {
  /** Baseline-to-baseline distance, as a multiple of the font size. */
  leading: number;
  /** Extra space between paragraphs, as a multiple of the font size. */
  paragraphGap: number;
  /** Extra space between rules and flavour text, as a multiple of the font size. */
  flavorGap: number;
  /** Ascender and descender extents of the font, as multiples of the font size. */
  ascent: number;
  descent: number;
}

type Piece =
  | { kind: "text"; text: string; italic: boolean }
  | { kind: "symbol"; symbol: string };

/** A word is a run of pieces with no space between them; lines only break between words. */
function toWords(inlines: Inline[]): Piece[][] {
  const words: Piece[][] = [];
  let current: Piece[] = [];
  const end = () => {
    if (current.length) words.push(current);
    current = [];
  };
  for (const inline of inlines) {
    if (inline.kind === "symbol") {
      current.push({ kind: "symbol", symbol: inline.symbol });
      continue;
    }
    const parts = inline.text.split(/( +)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^ +$/.test(part)) end();
      else current.push({ kind: "text", text: part, italic: inline.italic });
    }
  }
  end();
  return words;
}

export function layoutText(
  paragraphs: Paragraph[],
  width: number,
  size: number,
  measurer: Measurer,
  metrics: LayoutMetrics,
): TextBlock {
  const lines: Line[] = [];
  let baseline = metrics.ascent * size;
  let dividerY: number | null = null;
  let previousFlavor = false;

  paragraphs.forEach((paragraph, index) => {
    if (index > 0) {
      const crossing = paragraph.flavor && !previousFlavor;
      const gap = (crossing ? metrics.flavorGap : metrics.paragraphGap) * size;
      if (crossing) {
        // Midway between the last rules descender and the first flavour ascender.
        const above = baseline + metrics.descent * size;
        const below = baseline + metrics.leading * size + gap - metrics.ascent * size;
        dividerY = (above + below) / 2;
      }
      baseline += metrics.leading * size + gap;
    }
    previousFlavor = paragraph.flavor;

    let atoms: Atom[] = [];
    let x = 0;
    let firstLine = true;
    const pushLine = () => {
      if (!firstLine) baseline += metrics.leading * size;
      firstLine = false;
      lines.push({ atoms, width: x, baseline, paragraph: index, flavor: paragraph.flavor });
      atoms = [];
      x = 0;
    };

    for (const word of toWords(paragraph.inlines)) {
      const widths = word.map((p) =>
        p.kind === "symbol" ? measurer.symbol(p.symbol, size) : measurer.text(p.text, p.italic, size),
      );
      const wordWidth = widths.reduce((a, b) => a + b, 0);
      const first = word[0];
      const space = atoms.length
        ? measurer.text(" ", first.kind === "text" && first.italic, size)
        : 0;
      if (atoms.length && x + space + wordWidth > width) pushLine();
      else x += space;
      word.forEach((piece, i) => {
        atoms.push({ ...piece, x, width: widths[i] } as Atom);
        x += widths[i];
      });
    }
    if (atoms.length || firstLine) pushLine();
  });

  const last = lines[lines.length - 1];
  const height = last ? last.baseline + metrics.descent * size : 0;
  return { size, lines, height, dividerY };
}

export interface FitOptions {
  width: number;
  height: number;
  maxSize: number;
  minSize: number;
  step?: number;
  /** Extra acceptance test, e.g. "does not run under the P/T box". */
  accept?: (block: TextBlock) => boolean;
}

/** Finds the largest size at which the text fits the box, stepping down from `maxSize`. */
export function fitText(
  paragraphs: Paragraph[],
  options: FitOptions,
  measurer: Measurer,
  metrics: LayoutMetrics,
): TextBlock {
  const step = options.step ?? 2;
  let block = layoutText(paragraphs, options.width, options.maxSize, measurer, metrics);
  for (let size = options.maxSize; size >= options.minSize; size -= step) {
    block = layoutText(paragraphs, options.width, size, measurer, metrics);
    if (block.height <= options.height && (options.accept?.(block) ?? true)) return block;
  }
  return block;
}
