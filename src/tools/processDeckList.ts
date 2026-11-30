import { Card } from "scryfall-api";
import client from "./client";
import { chooseBestPrintings, COLLECTION_LIMIT, PREFERRED_SETS } from "./choosePrinting";
import { Deck } from "./types";
import chunk from "lodash/chunk";
import { v4 } from "uuid";

const format = /\d+ .+/
/** Share of cards assumed to need their own printing search, until the real number is known. */
const SEARCH_GUESS = 0.5;
/** Relative time each kind of request takes, for progress. */
const WEIGHT = { lookup: 3, search: 1 };
async function processDeckList(deckList: string, setErrors: (erros: string[]) => unknown, setLoading: (state: boolean) => unknown, newDataCallBack: (deck: Deck) => unknown, setProgress: (done: number, total: number) => unknown = () => undefined) {
    setLoading(true);
    const errors: string[] = [];
    const Deck: Deck = [];
    
    const parsedList: { count: number, name: string }[] = deckList.split("\n").filter(x => {
        if (["Mainboard", "Sideboard"].includes(x))
            return false;
        if (!x.trim())
            return false;
        if (!format.test(x.trim())) {
            errors.push(`${x} is not in the format "1 CardName"`)
            return false;
        }
        return true;
    }).map(x => {
        return {
            count: Number(x.substring(0, x.indexOf(' '))),
            name: x.substring(x.indexOf(' ') + 1).trim()
        }
    })

    const chunkedList = chunk(parsedList, 75);

    // Progress is measured in request time. A batched lookup takes roughly three times as long as
    // one card's search, so it weighs three. How many searches a batch needs is only known
    // part-way through; it starts as a guess and is corrected, and the bar never moves backwards.
    const plan = chunkedList.map((cards) => ({
        lookups: (1 + Math.ceil(cards.length * PREFERRED_SETS.length / COLLECTION_LIMIT)) * WEIGHT.lookup,
        searches: Math.ceil(cards.length * SEARCH_GUESS) * WEIGHT.search,
    }));
    const planned = (batches = plan) => batches.reduce((n, batch) => n + batch.lookups + batch.searches, 0);
    let done = 0;
    let shown = 0;
    // The weight of the request now in flight, counted as if finished, so the bar shows a first
    // step straight away instead of sitting empty until the first reply arrives.
    let inFlight = WEIGHT.lookup;
    const report = () => {
        shown = Math.max(shown, planned() ? Math.min(1, (done + inFlight) / planned()) : 0);
        setProgress(shown * 100, 100);
    };
    const step = (kind: keyof typeof WEIGHT) => { done += WEIGHT[kind]; report() };
    report();

    try {
    for (const [index, chunk] of chunkedList.entries()) {
        const identifiers = []
        for (const card of chunk) {
            identifiers.push({ "name": card.name.split("//")[0].trim() })
        }

        inFlight = WEIGHT.lookup;
        const { data } = await client.post(`/cards/collection`, { identifiers })
        step("lookup");

        for (const error of data.not_found) {
            errors.push(`Could not find ${error.name}`)
        }

        // One batched request checks the preferred sets; only Universes Beyond defaults cost one each beyond that.
        const cards = await chooseBestPrintings(data.data as Card[], {
            onSearchCount: (count) => {
                plan[index].searches = count * WEIGHT.search;
                inFlight = WEIGHT.search;
                report();
            },
            onRequest: step,
        });
        // Snap to the end of this batch in case it needed fewer requests than planned.
        done = planned(plan.slice(0, index + 1));
        report();

        for (const card of cards) {
            const count = chunk.find((x) => card.name.includes(x.name))?.count || 1;
            Deck.push({
                card,
                count,
                uuid: v4()
            })
        }
    }
    } catch {
        // Keep whatever loaded before the failure, and never leave the page stuck in its loading state.
        errors.push("Could not reach Scryfall. Some cards may be missing; try again in a moment.")
    }

    setErrors(errors);
    newDataCallBack(Deck);
    setLoading(false);
}

export default processDeckList