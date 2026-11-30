import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosAdapter } from "axios";

const START = 1_000_000;

/** Loads a fresh client (its queue is module state) whose requests are answered by `adapter`. */
async function freshClient(adapter: AxiosAdapter) {
  vi.resetModules();
  const { default: client, SPACING } = await import("./client");
  client.defaults.adapter = adapter;
  return { client, SPACING };
}

describe("Scryfall client rate limiting", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: START });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** An adapter that records when each request actually went out. */
  function recorder() {
    const sent: { url: string; at: number }[] = [];
    const adapter: AxiosAdapter = async (config) => {
      sent.push({ url: config.url ?? "", at: Date.now() - START });
      return { data: {}, status: 200, statusText: "OK", headers: {}, config };
    };
    return { sent, adapter };
  }

  it("spaces card lookups at two per second", async () => {
    const { sent, adapter } = recorder();
    const { client, SPACING } = await freshClient(adapter);
    const all = Promise.all([
      client.get("/cards/search?q=a"),
      client.post("/cards/collection", {}),
      client.get("/cards/search?q=b"),
      client.get("/cards/named?exact=c"),
    ]);
    await vi.runAllTimersAsync();
    await all;
    expect(sent.map((s) => s.at)).toEqual([0, SPACING.slow, SPACING.slow * 2, SPACING.slow * 3]);
    expect(SPACING.slow).toBeGreaterThanOrEqual(500);
  });

  it("spaces other endpoints at ten per second, independently of card lookups", async () => {
    const { sent, adapter } = recorder();
    const { client, SPACING } = await freshClient(adapter);
    const all = Promise.all([
      client.get("/cards/search?q=a"),
      client.get("/sets/abc"),
      client.get("/sets/def"),
      client.get("/cards/search?q=b"),
    ]);
    await vi.runAllTimersAsync();
    await all;
    const at = (url: string) => sent.find((s) => s.url === url)?.at;
    expect(at("/sets/abc")).toBe(0);
    expect(at("/sets/def")).toBe(SPACING.fast);
    expect(at("/cards/search?q=b")).toBe(SPACING.slow);
    expect(SPACING.fast).toBeGreaterThanOrEqual(100);
  });

  it("does not delay a request made after the queue has gone quiet", async () => {
    const { sent, adapter } = recorder();
    const { client } = await freshClient(adapter);
    await client.get("/cards/search?q=a");
    await vi.advanceTimersByTimeAsync(5_000);
    await client.get("/cards/search?q=b");
    expect(sent[1].at).toBe(5_000);
  });

  /** An adapter that answers 429 for the first `failures` requests, then succeeds. */
  function limited(failures: number) {
    const sent: number[] = [];
    const adapter: AxiosAdapter = async (config) => {
      sent.push(Date.now() - START);
      const status = sent.length <= failures ? 429 : 200;
      const response = { data: {}, status, statusText: "", headers: {}, config };
      if (status === 429) throw Object.assign(new Error("429"), { isAxiosError: true, config, response });
      return response;
    };
    return { sent, adapter };
  }

  it("waits out the penalty and retries once after a 429", async () => {
    const { sent, adapter } = limited(1);
    const { client } = await freshClient(adapter);
    const request = client.get("/cards/search?q=a");
    await vi.runAllTimersAsync();
    await expect(request).resolves.toMatchObject({ status: 200 });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBeGreaterThanOrEqual(30_000);
  });

  it("gives up after a second 429 instead of retrying forever", async () => {
    const { sent, adapter } = limited(Infinity);
    const { client } = await freshClient(adapter);
    const request = client.get("/cards/search?q=a").catch((e) => e);
    await vi.runAllTimersAsync();
    expect((await request).response.status).toBe(429);
    expect(sent).toHaveLength(2);
  });
});
