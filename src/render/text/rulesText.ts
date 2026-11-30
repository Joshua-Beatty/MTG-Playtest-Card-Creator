/**
 * Turns oracle and flavour text into styled runs.
 *
 * Italics follow printed-card conventions: reminder text in parentheses, and
 * ability words ("Landfall — ...") that lead a paragraph. Keyword abilities
 * that happen to use the same "Word — " shape stay upright.
 */
export type Inline =
  | { kind: "text"; text: string; italic: boolean }
  | { kind: "symbol"; symbol: string };

export interface Paragraph {
  inlines: Inline[];
  /** Flavour text paragraphs sit below the divider. */
  flavor: boolean;
}

/** Card data uses straight quotes; printed cards use curly ones. */
export function typographic(text: string): string {
  return text
    .replace(/(^|[\s(—])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s(—])'/g, "$1‘")
    .replace(/'/g, "’");
}

/** Real keyword abilities written as "Keyword — cost/effect"; these are not ability words. */
const UPRIGHT_LEADS = new Set([
  "boast", "forecast", "companion", "gotcha", "visit", "whack", "doodle", "buzz",
]);

const ABILITY_WORD = /^((?:• )?)([^—\n{}()]{2,40}?) — (?=\S)/;

function pushText(out: Inline[], text: string, italic: boolean) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.kind === "text" && last.italic === italic) last.text += text;
  else out.push({ kind: "text", text, italic });
}

/** Splits text into runs, italicising parenthesised spans and extracting {symbols}. */
function parseSpan(text: string, out: Inline[], baseItalic: boolean) {
  let depth = 0;
  let buffer = "";
  const flush = (italic: boolean) => {
    pushText(out, buffer, italic);
    buffer = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      const end = text.indexOf("}", i);
      if (end > i) {
        flush(baseItalic || depth > 0);
        out.push({ kind: "symbol", symbol: text.slice(i, end + 1) });
        i = end;
        continue;
      }
    }
    if (ch === "(") {
      flush(baseItalic || depth > 0);
      depth++;
      buffer += ch;
      continue;
    }
    if (ch === ")" && depth > 0) {
      buffer += ch;
      flush(true);
      depth--;
      continue;
    }
    buffer += ch;
  }
  flush(baseItalic || depth > 0);
}

export function parseOracleText(text: string): Paragraph[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const inlines: Inline[] = [];
      const match = ABILITY_WORD.exec(line);
      if (match && !UPRIGHT_LEADS.has(match[2].toLowerCase()) && !/\d/.test(match[2])) {
        pushText(inlines, match[1], false);
        pushText(inlines, match[2], true);
        pushText(inlines, " — ", false);
        parseSpan(line.slice(match[0].length), inlines, false);
      } else {
        parseSpan(line, inlines, false);
      }
      return { inlines, flavor: false };
    });
}

/** Flavour text is italic throughout; Scryfall marks upright words with *asterisks*. */
export function parseFlavorText(text: string): Paragraph[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const inlines: Inline[] = [];
      line.split("*").forEach((part, i) => pushText(inlines, part, i % 2 === 0));
      return { inlines, flavor: true };
    });
}
