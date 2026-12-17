import type { CacheEntry, CacheState, SentimentReading, TickerOutcome } from "./types";

/** An answer is reused for a day: one request per ticker per day at most. */
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const emptyCache = (): CacheState => ({ v: 1, entries: {}, sentiment: {} });

export function isFresh(fetchedAt: number, now: number): boolean {
  // A timestamp from the future (clock changed) is not trusted.
  return fetchedAt <= now && now - fetchedAt < CACHE_TTL_MS;
}

export function freshEntry(cache: CacheState, key: string, now: number): CacheEntry | undefined {
  const entry = cache.entries[key];
  return entry && isFresh(entry.fetchedAt, now) ? entry : undefined;
}

export function freshSentiment(cache: CacheState, key: string, now: number): SentimentReading | undefined {
  const reading = cache.sentiment[key];
  return reading && isFresh(reading.fetchedAt, now) ? reading : undefined;
}

export function putOutcome(cache: CacheState, key: string, outcome: TickerOutcome, now: number): CacheState {
  return { ...cache, entries: { ...cache.entries, [key]: { fetchedAt: now, outcome } } };
}

export function putSentiment(cache: CacheState, key: string, reading: SentimentReading): CacheState {
  return { ...cache, sentiment: { ...cache.sentiment, [key]: reading } };
}

/** Drops entries of tickers that are no longer shown, so the stored blob stays small. */
export function pruneCache(cache: CacheState, keep: Set<string>): CacheState {
  const entries: Record<string, CacheEntry> = {};
  const sentiment: Record<string, SentimentReading> = {};
  for (const [key, entry] of Object.entries(cache.entries)) if (keep.has(key)) entries[key] = entry;
  for (const [key, reading] of Object.entries(cache.sentiment)) if (keep.has(key)) sentiment[key] = reading;
  return { v: 1, entries, sentiment };
}

function isOutcome(value: unknown): value is TickerOutcome {
  if (typeof value !== "object" || value === null) return false;
  const status = (value as { status?: unknown }).status;
  if (status === "ok") {
    const stats = (value as { stats?: unknown }).stats as { lastDate?: unknown; lastValue?: unknown } | undefined;
    return !!stats && typeof stats.lastDate === "string" && typeof stats.lastValue === "number";
  }
  return status === "not_listed" || status === "unsupported" || status === "no_data";
}

export function parseCache(raw: string | null): CacheState {
  if (!raw) return emptyCache();
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return emptyCache();
    const { v, entries, sentiment } = data as { v?: unknown; entries?: unknown; sentiment?: unknown };
    if (v !== 1 || typeof entries !== "object" || entries === null) return emptyCache();
    const cleanEntries: Record<string, CacheEntry> = {};
    for (const [key, value] of Object.entries(entries as Record<string, unknown>)) {
      const entry = value as Partial<CacheEntry> | null;
      if (entry && typeof entry.fetchedAt === "number" && isOutcome(entry.outcome)) cleanEntries[key] = entry as CacheEntry;
    }
    const cleanSentiment: Record<string, SentimentReading> = {};
    if (typeof sentiment === "object" && sentiment !== null) {
      for (const [key, value] of Object.entries(sentiment as Record<string, unknown>)) {
        const r = value as Partial<SentimentReading> | null;
        if (r && typeof r.fetchedAt === "number" && (r.value === null || typeof r.value === "number")) {
          cleanSentiment[key] = { fetchedAt: r.fetchedAt, value: r.value ?? null, date: typeof r.date === "string" ? r.date : null };
        }
      }
    }
    return { v: 1, entries: cleanEntries, sentiment: cleanSentiment };
  } catch {
    return emptyCache();
  }
}
