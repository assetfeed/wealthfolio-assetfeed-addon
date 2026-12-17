import {
  DEFAULT_DAYS,
  MIN_DAYS,
  fetchChart,
  isDifferentAsset,
  isFatal,
  type FetchFailureKind,
  type NetworkLike,
} from "./api";
import { isUnsupportedCoin, lookupIdentifier } from "./coins";
import { freshEntry, freshSentiment, putOutcome, putSentiment } from "./cache";
import { computeMentionStats, latestIndexPoint } from "./stats";
import { tickerKey } from "./tickers";
import type { CacheState, TickerOutcome, TickerRef } from "./types";

/** Tickers sent to AssetFeed in one update, at most one request each. */
export const MAX_TICKERS_PER_REFRESH = 25;
/** A plan limit found out in one update is remembered this long, then tried again in case the plan changed. */
export const WINDOW_MEMORY_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CONSECUTIVE_FAILURES = 3;

export interface Stop {
  kind: FetchFailureKind;
  message: string;
  retryAfterSecs?: number;
}

export interface RefreshResult {
  cache: CacheState;
  /** Requests actually sent. Never above MAX_TICKERS_PER_REFRESH. */
  requests: number;
  /** Tickers that needed an update but were left for the next one (cap reached or update stopped). */
  deferred: number;
  /** Tickers that failed for a reason that is not cached (network, server). */
  failed: number;
  stopped?: Stop;
  /** History window used, in days; stored so the next update asks for it directly. */
  windowDays: number;
}

export function staleTickers(tickers: TickerRef[], cache: CacheState, now: number): TickerRef[] {
  return tickers.filter((t) => !freshEntry(cache, tickerKey(t), now));
}

/**
 * Updates every ticker whose cached answer is older than a day, one request each, up to the cap.
 * 401, 403 and 429 stop the update at once; 422 means "no data" for that ticker and the update goes on.
 */
export async function refreshTickers(
  network: NetworkLike,
  tickers: TickerRef[],
  startCache: CacheState,
  options: { now: () => number; windowDays?: number },
): Promise<RefreshResult> {
  let cache = startCache;
  let windowDays = options.windowDays ?? DEFAULT_DAYS;
  let requests = 0;
  let failed = 0;
  let consecutive = 0;
  let stopped: Stop | undefined;

  const queue = staleTickers(tickers, cache, options.now());
  let index = 0;

  while (index < queue.length && requests < MAX_TICKERS_PER_REFRESH && !stopped) {
    const ref = queue[index];
    requests += 1;
    const result = await fetchChart(network, ref, "mentions", windowDays);
    const key = tickerKey(ref);

    if (result.ok) {
      consecutive = 0;
      const { chart } = result;
      if (isDifferentAsset(lookupIdentifier(ref), chart.identifier)) {
        cache = putOutcome(cache, key, mismatchOutcome(ref, chart.identifier), options.now());
      } else {
        const stats = computeMentionStats(chart.series);
        cache = putOutcome(
          cache,
          key,
          stats
            ? { status: "ok", identifier: chart.identifier, name: chart.name, stats }
            : { status: "no_data", message: "AssetFeed returned no post counts for this ticker yet." },
          options.now(),
        );
      }
      index += 1;
      continue;
    }

    if (result.kind === "tier_restricted") {
      const limit = result.limitDays;
      if (limit !== undefined && limit >= MIN_DAYS && limit < windowDays) {
        // The plan covers fewer days than asked: ask for what it covers and retry this ticker (the retry counts as a request).
        windowDays = limit;
        continue;
      }
      stopped = { kind: "forbidden", message: result.message };
      break;
    }

    if (result.kind === "no_data") {
      consecutive = 0;
      cache = putOutcome(cache, key, { status: "no_data", message: "AssetFeed has no data for this ticker." }, options.now());
      index += 1;
      continue;
    }

    if (isFatal(result.kind)) {
      stopped = { kind: result.kind, message: result.message, retryAfterSecs: result.retryAfterSecs };
      break;
    }

    // Network trouble or a server error: not cached, so a later update tries again.
    failed += 1;
    consecutive += 1;
    index += 1;
    if (consecutive >= MAX_CONSECUTIVE_FAILURES) {
      stopped = { kind: result.kind, message: result.message };
    }
  }

  return { cache, requests, deferred: queue.length - index, failed, stopped, windowDays };
}

export type SentimentResult =
  | { ok: true; cache: CacheState; value: number | null; date: string | null; requested: boolean; unmatched?: "not_listed" | "unsupported" }
  | { ok: false; kind: FetchFailureKind; message: string; retryAfterSecs?: number };

/**
 * Sentiment (0-100) of one ticker, asked for only when the user opens its row. A reading
 * from the last day is reused, so a row can be opened as often as you like.
 */
export async function loadSentiment(
  network: NetworkLike,
  ref: TickerRef,
  cache: CacheState,
  now: number,
): Promise<SentimentResult> {
  const key = tickerKey(ref);
  const known = freshSentiment(cache, key, now);
  if (known) return { ok: true, cache, value: known.value, date: known.date, requested: false };

  const result = await fetchChart(network, ref, "index", MIN_DAYS);
  if (!result.ok) {
    if (result.kind === "no_data") {
      return { ok: true, cache: persist(cache, key, now, null, null), value: null, date: null, requested: true };
    }
    return { ok: false, kind: result.kind, message: result.message, retryAfterSecs: result.retryAfterSecs };
  }
  if (isDifferentAsset(lookupIdentifier(ref), result.chart.identifier)) {
    return {
      ok: true,
      cache: persist(cache, key, now, null, null),
      value: null,
      date: null,
      requested: true,
      unmatched: mismatchOutcome(ref, result.chart.identifier).status as "not_listed" | "unsupported",
    };
  }
  const point = latestIndexPoint(result.chart.series);
  return {
    ok: true,
    cache: persist(cache, key, now, point?.value ?? null, point?.date ?? null),
    value: point?.value ?? null,
    date: point?.date ?? null,
    requested: true,
  };
}

/** What a wrong identifier in the answer means: another company for stocks and ETFs, a coin not covered yet for crypto. */
function mismatchOutcome(ref: TickerRef, matched: string): TickerOutcome {
  return isUnsupportedCoin(ref) ? { status: "unsupported", matchedIdentifier: matched } : { status: "not_listed", matchedIdentifier: matched };
}

function persist(cache: CacheState, key: string, now: number, value: number | null, date: string | null): CacheState {
  return putSentiment(cache, key, { fetchedAt: now, value, date });
}
