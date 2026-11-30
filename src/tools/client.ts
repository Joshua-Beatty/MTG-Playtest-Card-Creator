import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";

/**
 * The one client for the Scryfall API. Every request is spaced to stay inside
 * Scryfall's published limits (https://scryfall.com/docs/api/rate-limits):
 * 2 per second for the card lookup endpoints below, 10 per second for the rest.
 * Image and file hosts (*.scryfall.io) are not rate limited and do not use this.
 */
const SLOW_ENDPOINTS = /^\/cards\/(search|named|random|collection)\b/;
/** Gap between request starts for each group, with a little margin over the limit. */
export const SPACING = { slow: 550, fast: 110 };
/** After a "too many requests" reply Scryfall limits access for 30 seconds. */
const BACKOFF = 31_000;

/** When the next request in each group may start. */
const nextStart = { slow: 0, fast: 0 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reserves the next free start time for this request's group and waits for it. */
async function waitForTurn(url: string | undefined) {
    const group = SLOW_ENDPOINTS.test(url ?? "") ? "slow" : "fast";
    const now = Date.now();
    const start = Math.max(now, nextStart[group]);
    nextStart[group] = start + SPACING[group];
    if (start > now) await sleep(start - now);
}

const client = axios.create({ baseURL: "https://api.scryfall.com" });

client.interceptors.request.use(async (config) => {
    await waitForTurn(config.url);
    return config;
});

client.interceptors.response.use(undefined, async (error: AxiosError) => {
    const config = error.config as (InternalAxiosRequestConfig & { retried?: boolean }) | undefined;
    if (error.response?.status !== 429 || !config || config.retried) throw error;
    // Hold everything back until the penalty has passed, then try this request once more.
    const resume = Date.now() + BACKOFF;
    nextStart.slow = Math.max(nextStart.slow, resume);
    nextStart.fast = Math.max(nextStart.fast, resume);
    config.retried = true;
    return client.request(config);
});

export default client;
