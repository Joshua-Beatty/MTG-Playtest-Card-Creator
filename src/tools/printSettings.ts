import { defaultPrintOptions, type DfcMode, type PrintOptions } from "./printDeck";

const STORAGE_KEY = "printOptions";
const DFC_MODES: DfcMode[] = ["inline", "duplex-long", "duplex-short"];

/** The two methods of `localStorage` used here, so tests can pass a stand-in. */
type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * Reads the saved print options. Anything missing or unrecognised falls back to
 * its default, so stale or hand-edited data can never produce an invalid option.
 */
export function loadPrintOptions(store: Store = localStorage): PrintOptions {
    try {
        const saved = JSON.parse(store.getItem(STORAGE_KEY) ?? "{}");
        return {
            bleed: typeof saved?.bleed === "boolean" ? saved.bleed : defaultPrintOptions.bleed,
            dfc: DFC_MODES.includes(saved?.dfc) ? saved.dfc : defaultPrintOptions.dfc,
        };
    } catch {
        // Unreadable JSON, or storage is blocked (private browsing, embedded frames).
        return defaultPrintOptions;
    }
}

export function savePrintOptions(options: PrintOptions, store: Store = localStorage) {
    try {
        store.setItem(STORAGE_KEY, JSON.stringify(options));
    } catch {
        // Storage full or blocked: the options still apply for this visit.
    }
}
