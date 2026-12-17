import { describe, expect, it } from "vitest";
import type { NetworkLike } from "../src/lib/api";
import { CACHE_TTL_MS, emptyCache, freshEntry, parseCache, pruneCache } from "../src/lib/cache";
import { MAX_TICKERS_PER_REFRESH, loadSentiment, refreshTickers, staleTickers } from "../src/lib/refresh";
import type { TickerRef } from "../src/lib/types";

const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const series = (values: number[]) => values.map((value, i) => ({ date: `2026-12-${String(9 + i).padStart(2, "0")}`, value }));
const okBody = (identifier: string, values: number[]) =>
  JSON.stringify({ success: true, data: { asset: { identifier, name: `${identifier} Corp` }, series: series(values) } });
const errBody = (code: string, message = "x") => JSON.stringify({ success: false, error: { code, message } });

type Handler = (url: URL, n: number) => { status: number; body: string; headers?: Record<string, string> } | Error;
function fakeNetwork(handler: Handler) {
  const urls: URL[] = [];
  const network: NetworkLike = {
    request: async (req) => {
      const url = new URL(req.url);
      urls.push(url);
      const out = handler(url, urls.length);
      if (out instanceof Error) throw out;
      return { status: out.status, headers: out.headers ?? {}, body: out.body };
    },
  };
  return { network, urls };
}
const tick = (identifier: string, assetClass: TickerRef["assetClass"] = "stock"): TickerRef => ({ assetClass, identifier });
const many = (n: number) => Array.from({ length: n }, (_, i) => tick(`T${i}`));
const happy: Handler = (url) => ({ status: 200, body: okBody(url.searchParams.get("identifier")!, [10, 10, 10, 10, 10, 10, 50]) });
const opts = { now: () => NOW };

describe("refreshTickers", () => {
  it("sends exactly one request per ticker", async () => {
    const { network, urls } = fakeNetwork(happy);
    const r = await refreshTickers(network, [tick("AAPL"), tick("MSFT"), tick("BTC", "crypto")], emptyCache(), opts);
    expect(urls.length).toBe(3);
    expect(r.requests).toBe(3);
    expect(urls.map((u) => u.searchParams.get("kind"))).toEqual(["mentions", "mentions", "mentions"]);
    expect(urls.map((u) => u.searchParams.get("class"))).toEqual(["stock", "stock", "crypto"]);
    expect(urls[0].searchParams.get("days")).toBe("7");
    const entry = freshEntry(r.cache, "stock:AAPL", NOW)!;
    expect(entry.outcome).toMatchObject({ status: "ok", stats: { lastValue: 50, baselineAvg: 10, elevated: true } });
  });

  it("never sends more than 25 requests and reports what is left", async () => {
    const { network, urls } = fakeNetwork(happy);
    const r = await refreshTickers(network, many(40), emptyCache(), opts);
    expect(urls.length).toBe(MAX_TICKERS_PER_REFRESH);
    expect(r.requests).toBe(25);
    expect(r.deferred).toBe(15);
    // The next update continues with the rest and does not repeat the 25 cached ones.
    const second = await refreshTickers(network, many(40), r.cache, opts);
    expect(second.requests).toBe(15);
    expect(second.deferred).toBe(0);
  });

  it("uses the cache for a day and asks again after it", async () => {
    const { network, urls } = fakeNetwork(happy);
    const first = await refreshTickers(network, [tick("AAPL")], emptyCache(), opts);
    expect(urls.length).toBe(1);
    const again = await refreshTickers(network, [tick("AAPL")], first.cache, { now: () => NOW + CACHE_TTL_MS - 1000 });
    expect(again.requests).toBe(0);
    expect(urls.length).toBe(1);
    const nextDay = await refreshTickers(network, [tick("AAPL")], first.cache, { now: () => NOW + CACHE_TTL_MS + 1000 });
    expect(nextDay.requests).toBe(1);
  });

  it.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [429, "rate_limited"],
  ])("stops at the first %i and sends nothing more", async (status, kind) => {
    const { network, urls } = fakeNetwork((url, n) => (n === 2 ? { status, body: errBody("denied"), headers: { "Retry-After": "60" } } : happy(url, n)));
    const r = await refreshTickers(network, many(10), emptyCache(), opts);
    expect(urls.length).toBe(2);
    expect(r.stopped?.kind).toBe(kind);
    expect(r.deferred).toBe(9); // the failing ticker and the 8 after it
    expect(freshEntry(r.cache, "stock:T0", NOW)).toBeDefined();
    expect(freshEntry(r.cache, "stock:T1", NOW)).toBeUndefined();
  });

  it("goes on after 422 and remembers 'no data' for the day", async () => {
    const { network, urls } = fakeNetwork((url, n) => (n === 2 ? { status: 422, body: errBody("unavailable", "No stock found") } : happy(url, n)));
    const r = await refreshTickers(network, many(4), emptyCache(), opts);
    expect(urls.length).toBe(4);
    expect(r.stopped).toBeUndefined();
    expect(freshEntry(r.cache, "stock:T1", NOW)!.outcome.status).toBe("no_data");
    expect(freshEntry(r.cache, "stock:T3", NOW)!.outcome.status).toBe("ok");
    const again = await refreshTickers(network, many(4), r.cache, opts);
    expect(again.requests).toBe(0);
  });

  it("shows 'not listed' when AssetFeed matched another company", async () => {
    const { network } = fakeNetwork(() => ({ status: 200, body: okBody("AAPL", [1, 2, 3]) }));
    const r = await refreshTickers(network, [tick("APLE")], emptyCache(), opts);
    expect(freshEntry(r.cache, "stock:APLE", NOW)!.outcome).toEqual({ status: "not_listed", matchedIdentifier: "AAPL" });
  });

  it("treats an empty series as no data", async () => {
    const { network } = fakeNetwork((url) => ({ status: 200, body: okBody(url.searchParams.get("identifier")!, []) }));
    const r = await refreshTickers(network, [tick("AAPL")], emptyCache(), opts);
    expect(freshEntry(r.cache, "stock:AAPL", NOW)!.outcome.status).toBe("no_data");
  });

  it("does not cache network failures and stops after three in a row", async () => {
    const { network, urls } = fakeNetwork(() => new Error("offline"));
    const r = await refreshTickers(network, many(10), emptyCache(), opts);
    expect(urls.length).toBe(3);
    expect(r.failed).toBe(3);
    expect(r.stopped?.kind).toBe("network");
    expect(Object.keys(r.cache.entries)).toHaveLength(0);
  });

  it("stops at once when Wealthfolio refuses to send the request", async () => {
    const { network, urls } = fakeNetwork(() => new Error("Check your input and try again."));
    const r = await refreshTickers(network, many(10), emptyCache(), opts);
    expect(urls.length).toBe(1);
    expect(r.stopped?.kind).toBe("refused");
  });

  it("falls back to the plan's window on a free key, within the 25-request budget", async () => {
    const msg = "Your Free plan includes up to 3 days of history; you asked for 7. Request 3 days, upgrade your plan, or email x for longer history.";
    const { network, urls } = fakeNetwork((url) =>
      url.searchParams.get("days") === "7"
        ? { status: 403, body: errBody("tier_restricted", msg) }
        : { status: 200, body: okBody(url.searchParams.get("identifier")!, [10, 10, 30]) },
    );
    const r = await refreshTickers(network, many(30), emptyCache(), opts);
    expect(r.windowDays).toBe(3);
    expect(urls.map((u) => u.searchParams.get("days"))).toEqual(["7", ...Array(24).fill("3")]);
    expect(r.requests).toBe(25);
    expect(r.deferred).toBe(6);
    expect(r.stopped).toBeUndefined();
    const stats = (freshEntry(r.cache, "stock:T0", NOW)!.outcome as { stats: { baselineDays: number } }).stats;
    expect(stats.baselineDays).toBe(2);
  });

  it("starts from a remembered window without a wasted request", async () => {
    const { network, urls } = fakeNetwork(happy);
    await refreshTickers(network, [tick("AAPL")], emptyCache(), { now: () => NOW, windowDays: 3 });
    expect(urls[0].searchParams.get("days")).toBe("3");
  });

  it("stops on a 403 tier message it cannot act on", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 403, body: errBody("tier_restricted", "Upgrade.") }));
    const r = await refreshTickers(network, many(5), emptyCache(), opts);
    expect(urls.length).toBe(1);
    expect(r.stopped?.kind).toBe("forbidden");
  });
});

/** What the live API answers for a coin: the identifier is the slug, not the ticker. */
const coinBody = (slug: string, name: string, values: number[], kind: "mentions" | "index" = "mentions") =>
  JSON.stringify({
    success: true,
    data: { asset: { class: "crypto", identifier: slug, name }, kind, unit: "mentions per day", days: 7, series: series(values) },
    meta: null,
  });

describe("coins are asked for by slug", () => {
  it("BTC: asks bitcoin, accepts the answer 'bitcoin' and shows data under the ticker BTC", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: coinBody("bitcoin", "Bitcoin", [400, 410, 420, 400, 430, 410, 900]) }));
    const r = await refreshTickers(network, [tick("BTC", "crypto")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("bitcoin");
    expect(urls[0].searchParams.get("class")).toBe("crypto");
    const entry = freshEntry(r.cache, "crypto:BTC", NOW)!;
    expect(entry.outcome).toMatchObject({ status: "ok", identifier: "bitcoin", name: "Bitcoin", stats: { lastValue: 900, elevated: true } });
  });

  it("ETH: asks ethereum and accepts 'ethereum'", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: coinBody("ethereum", "Ethereum", [200, 210, 190, 200, 205, 195, 210]) }));
    const r = await refreshTickers(network, [tick("ETH", "crypto")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("ethereum");
    expect(freshEntry(r.cache, "crypto:ETH", NOW)!.outcome).toMatchObject({ status: "ok", stats: { lastValue: 210, elevated: false } });
  });

  it("accepts the answer only when the identifier equals what was asked", async () => {
    // Asked "bitcoin" but answered with another coin's slug: not accepted.
    const { network } = fakeNetwork(() => ({ status: 200, body: coinBody("bitcoin-cash", "Bitcoin Cash", [5, 5, 5]) }));
    const r = await refreshTickers(network, [tick("BTC", "crypto")], emptyCache(), opts);
    expect(freshEntry(r.cache, "crypto:BTC", NOW)!.outcome.status).not.toBe("ok");
  });

  it("a coin outside the table is asked by ticker and accepted when the answer matches", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: coinBody("WIF", "dogwifhat", [10, 10, 10, 30]) }));
    const r = await refreshTickers(network, [tick("WIF", "crypto")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("WIF");
    expect(freshEntry(r.cache, "crypto:WIF", NOW)!.outcome.status).toBe("ok");
  });

  it("UNI: asks uniswap and accepts 'uniswap'", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: coinBody("uniswap", "Uniswap", [20, 22, 21, 20, 19, 23, 60]) }));
    const r = await refreshTickers(network, [tick("UNI", "crypto")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("uniswap");
    expect(freshEntry(r.cache, "crypto:UNI", NOW)!.outcome).toMatchObject({ status: "ok", identifier: "uniswap", stats: { lastValue: 60 } });
  });

  it("TON: asks gram, accepts 'gram' and a token answered under 'ton' is not accepted", async () => {
    const good = fakeNetwork(() => ({ status: 200, body: coinBody("gram", "Gram (prev. Toncoin)", [30, 31, 29, 30, 32, 30, 33]) }));
    const r = await refreshTickers(good.network, [tick("TON", "crypto")], emptyCache(), opts);
    expect(good.urls[0].searchParams.get("identifier")).toBe("gram");
    expect(freshEntry(r.cache, "crypto:TON", NOW)!.outcome).toMatchObject({ status: "ok", name: "Gram (prev. Toncoin)" });
    const other = fakeNetwork(() => ({ status: 200, body: coinBody("ton-token", "Other", [1, 2, 3]) }));
    const r2 = await refreshTickers(other.network, [tick("TON", "crypto")], emptyCache(), opts);
    expect(freshEntry(r2.cache, "crypto:TON", NOW)!.outcome.status).not.toBe("ok");
  });

  it("a coin outside the table with another identifier in the answer is 'not supported yet', not 'not listed'", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: coinBody("pepe-2", "Pepe 2.0", [1, 2, 3]) }));
    const r = await refreshTickers(network, [tick("PEPE", "crypto")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("PEPE");
    expect(freshEntry(r.cache, "crypto:PEPE", NOW)!.outcome).toEqual({ status: "unsupported", matchedIdentifier: "pepe-2" });
    // Remembered for the day like every other answer.
    const again = await refreshTickers(network, [tick("PEPE", "crypto")], r.cache, opts);
    expect(again.requests).toBe(0);
  });

  it("stocks and ETFs are unchanged: asked by ticker, a different company stays 'not listed'", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: okBody("AAPL", [1, 2, 3]) }));
    const r = await refreshTickers(network, [tick("APLE"), tick("SPY", "etf")], emptyCache(), opts);
    expect(urls.map((u) => u.searchParams.get("identifier"))).toEqual(["APLE", "SPY"]);
    expect(freshEntry(r.cache, "stock:APLE", NOW)!.outcome).toEqual({ status: "not_listed", matchedIdentifier: "AAPL" });
  });

  it("a ticker that equals a coin's but is a stock is not turned into the coin", async () => {
    const { network, urls } = fakeNetwork((url) => ({ status: 200, body: okBody(url.searchParams.get("identifier")!, [10, 10, 10, 10]) }));
    await refreshTickers(network, [tick("LINK", "stock")], emptyCache(), opts);
    expect(urls[0].searchParams.get("identifier")).toBe("LINK");
    expect(urls[0].searchParams.get("class")).toBe("stock");
  });
});

describe("monthly allowance used up (429)", () => {
  const used = (code: string) => ({
    status: 429,
    body: JSON.stringify({ success: false, error: { code, message: "no more", resets_at: "2027-01-01T00:00:00Z" } }),
    headers: { "Retry-After": "60" },
  });

  it.each(["credits_exhausted", "insufficient_credits"])("%s stops the update with the reset date and no 'try again'", async (code) => {
    const { network, urls } = fakeNetwork((url, n) => (n === 2 ? used(code) : happy(url, n)));
    const r = await refreshTickers(network, many(6), emptyCache(), opts);
    expect(urls.length).toBe(2);
    expect(r.stopped).toMatchObject({ kind: "allowance_used", message: "The monthly request allowance for this key is used up. It resets on 1 Jan 2027." });
    expect(r.stopped?.message).not.toMatch(/try again/i);
    expect(r.stopped?.retryAfterSecs).toBeUndefined();
  });

  it("opening a row shows the same message", async () => {
    const { network } = fakeNetwork(() => used("credits_exhausted"));
    expect(await loadSentiment(network, tick("AAPL"), emptyCache(), NOW)).toMatchObject({
      ok: false,
      kind: "allowance_used",
      message: "The monthly request allowance for this key is used up. It resets on 1 Jan 2027.",
    });
  });

  it("any other 429 stays a plain rate limit", async () => {
    const { network } = fakeNetwork(() => ({ status: 429, body: errBody("rate_limited", "slow down"), headers: { "Retry-After": "60" } }));
    const r = await refreshTickers(network, many(3), emptyCache(), opts);
    expect(r.stopped).toMatchObject({ kind: "rate_limited", retryAfterSecs: 60 });
  });
});

describe("sentiment of coins", () => {
  const idx = (slug: string, values: (number | null)[]) => coinBody(slug, "n", values as number[], "index");

  it("BTC sentiment is asked by slug and read from the slug answer", async () => {
    const { network, urls } = fakeNetwork(() => ({ status: 200, body: idx("bitcoin", [55, 61]) }));
    const r = await loadSentiment(network, tick("BTC", "crypto"), emptyCache(), NOW);
    expect(urls[0].searchParams.get("identifier")).toBe("bitcoin");
    expect(urls[0].searchParams.get("kind")).toBe("index");
    expect(r).toMatchObject({ ok: true, value: 61, requested: true });
    expect((r as { unmatched?: string }).unmatched).toBeUndefined();
  });

  it("a coin outside the table whose answer does not match is reported as unsupported", async () => {
    const { network } = fakeNetwork(() => ({ status: 200, body: idx("pepe-2", [70]) }));
    expect(await loadSentiment(network, tick("PEPE", "crypto"), emptyCache(), NOW)).toMatchObject({ ok: true, value: null, unmatched: "unsupported" });
  });

  it("a stock with another company in the answer is reported as not listed", async () => {
    const { network } = fakeNetwork(() => ({ status: 200, body: okBody("AAPL", [70]) }));
    expect(await loadSentiment(network, tick("APLE"), emptyCache(), NOW)).toMatchObject({ ok: true, value: null, unmatched: "not_listed" });
  });
});

describe("staleTickers", () => {
  it("lists only tickers without a fresh answer", async () => {
    const { network } = fakeNetwork(happy);
    const r = await refreshTickers(network, [tick("AAPL")], emptyCache(), opts);
    expect(staleTickers([tick("AAPL"), tick("MSFT")], r.cache, NOW).map((t) => t.identifier)).toEqual(["MSFT"]);
  });
});

describe("loadSentiment", () => {
  const indexBody = (identifier: string, values: (number | null)[]) =>
    JSON.stringify({ success: true, data: { asset: { identifier, name: "n" }, kind: "index", series: values.map((value, i) => ({ date: `2026-12-${15 + i}`, value })) } });

  it("asks once for the index with the shortest window and reuses the answer", async () => {
    const { network, urls } = fakeNetwork((url) => ({ status: 200, body: indexBody(url.searchParams.get("identifier")!, [41, 63, null]) }));
    const first = await loadSentiment(network, tick("AAPL"), emptyCache(), NOW);
    expect(first).toMatchObject({ ok: true, value: 63, date: "2026-12-16", requested: true });
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.get("kind")).toBe("index");
    expect(urls[0].searchParams.get("days")).toBe("3");
    if (!first.ok) throw new Error();
    const second = await loadSentiment(network, tick("AAPL"), first.cache, NOW + 1000);
    expect(second).toMatchObject({ ok: true, value: 63, requested: false });
    expect(urls).toHaveLength(1);
    const later = await loadSentiment(network, tick("AAPL"), first.cache, NOW + CACHE_TTL_MS + 1);
    expect(later).toMatchObject({ requested: true });
    expect(urls).toHaveLength(2);
  });

  it("gives null when the days had too few posts, or the ticker has no index", async () => {
    const quiet = fakeNetwork((url) => ({ status: 200, body: indexBody(url.searchParams.get("identifier")!, [null, null]) }));
    expect(await loadSentiment(quiet.network, tick("AAPL"), emptyCache(), NOW)).toMatchObject({ ok: true, value: null });
    const none = fakeNetwork(() => ({ status: 422, body: errBody("unavailable", "This asset has no mention data") }));
    expect(await loadSentiment(none.network, tick("AAPL"), emptyCache(), NOW)).toMatchObject({ ok: true, value: null });
  });

  it("does not show another company's sentiment", async () => {
    const { network } = fakeNetwork(() => ({ status: 200, body: indexBody("AAPL", [70]) }));
    expect(await loadSentiment(network, tick("APLE"), emptyCache(), NOW)).toMatchObject({ ok: true, value: null });
  });

  it("reports key and limit problems", async () => {
    const { network } = fakeNetwork(() => ({ status: 401, body: errBody("unauthenticated") }));
    expect(await loadSentiment(network, tick("AAPL"), emptyCache(), NOW)).toMatchObject({ ok: false, kind: "unauthorized" });
  });
});

describe("cache storage", () => {
  it("survives a round trip, drops junk and prunes", async () => {
    const { network } = fakeNetwork(happy);
    const r = await refreshTickers(network, [tick("AAPL"), tick("MSFT")], emptyCache(), opts);
    const back = parseCache(JSON.stringify(r.cache));
    expect(Object.keys(back.entries).sort()).toEqual(["stock:AAPL", "stock:MSFT"]);
    const unsupported = { v: 1, entries: { "crypto:PEPE": { fetchedAt: 1, outcome: { status: "unsupported", matchedIdentifier: "pepe-2" } } }, sentiment: {} };
    expect(parseCache(JSON.stringify(unsupported)).entries["crypto:PEPE"]?.outcome.status).toBe("unsupported");
    expect(parseCache("garbage")).toEqual(emptyCache());
    expect(parseCache(JSON.stringify({ v: 2, entries: {} }))).toEqual(emptyCache());
    expect(parseCache(JSON.stringify({ v: 1, entries: { a: { fetchedAt: 1, outcome: { status: "ok" } }, b: 5 } })).entries).toEqual({});
    expect(Object.keys(pruneCache(r.cache, new Set(["stock:AAPL"])).entries)).toEqual(["stock:AAPL"]);
  });
});
