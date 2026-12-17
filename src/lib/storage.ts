import { WINDOW_MEMORY_MS } from "./refresh";
import { parseCache } from "./cache";
import { parseWatchlist } from "./tickers";
import type { CacheState, WatchItem } from "./types";

/** The slice of `ctx.api.storage` this module needs. */
export interface StorageLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const WATCHLIST = "watchlist.v1";
const CACHE = "cache.v2";
/** Version 0.1.0 stored answers here; some wrongly said "not listed" for coins, so they are dropped. */
const OLD_CACHE = "cache.v1";
const WINDOW = "window.v1";
/** Set once a key has been saved. The key itself is never read back, so this flag is how the page knows. */
const KEY_SAVED = "key-saved.v1";

export const loadWatchlist = async (s: StorageLike): Promise<WatchItem[]> => parseWatchlist(await s.get(WATCHLIST));
export const saveWatchlist = (s: StorageLike, list: WatchItem[]) => s.set(WATCHLIST, JSON.stringify(list));

export const loadCache = async (s: StorageLike): Promise<CacheState> => {
  void s.delete(OLD_CACHE).catch(() => undefined);
  return parseCache(await s.get(CACHE));
};
export const saveCache = (s: StorageLike, cache: CacheState) => s.set(CACHE, JSON.stringify(cache));

export const loadKeySaved = async (s: StorageLike): Promise<boolean> => (await s.get(KEY_SAVED)) === "1";
export const markKeySaved = (s: StorageLike) => s.set(KEY_SAVED, "1");
export const clearKeySaved = (s: StorageLike) => s.delete(KEY_SAVED);

/** History window learned from the plan limit, valid for a week. */
export async function loadWindow(s: StorageLike, now: number): Promise<number | undefined> {
  try {
    const data = JSON.parse((await s.get(WINDOW)) ?? "null") as { days?: unknown; at?: unknown } | null;
    if (data && typeof data.days === "number" && typeof data.at === "number" && data.at <= now && now - data.at < WINDOW_MEMORY_MS) {
      return data.days;
    }
  } catch {
    // ignore a damaged value
  }
  return undefined;
}
export const saveWindow = (s: StorageLike, days: number, now: number) => s.set(WINDOW, JSON.stringify({ days, at: now }));
