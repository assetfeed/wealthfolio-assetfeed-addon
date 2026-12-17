import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AddonContext } from "@wealthfolio/addon-sdk";
import { Button } from "@wealthfolio/ui";
import { SECRET_KEY, DEFAULT_DAYS } from "../lib/api";
import { emptyCache, pruneCache } from "../lib/cache";
import { loadAllHoldings } from "../lib/holdings";
import { formatMoment } from "../lib/dates";
import { MAX_TICKERS_PER_REFRESH, loadSentiment, refreshTickers, staleTickers, type Stop } from "../lib/refresh";
import {
  clearKeySaved,
  loadCache,
  loadKeySaved,
  loadWatchlist,
  loadWindow,
  markKeySaved,
  saveCache,
  saveWatchlist,
  saveWindow,
} from "../lib/storage";
import { addWatchItem, collectPositions, tickerKey, MAX_WATCHLIST } from "../lib/tickers";
import type { AssetClass, CacheState, TickerRef, WatchItem } from "../lib/types";
import { DataCredit } from "../components/DataCredit";
import { KeyCard } from "../components/KeyCard";
import { TickerSection, type SentimentView } from "../components/TickerSection";
import { WatchForm } from "../components/WatchForm";

type Notice = { tone: "info" | "error"; text: string };

interface Boot {
  watch: WatchItem[];
  cache: CacheState;
  keySaved: boolean;
  windowDays: number;
}

function stopText(stop: Stop): string {
  switch (stop.kind) {
    case "unauthorized":
      return `${stop.message} Updating stopped. Replace the key and update again.`;
    case "forbidden":
      return `${stop.message} Updating stopped.`;
    case "rate_limited": {
      const wait = stop.retryAfterSecs ? ` Try again in about ${Math.max(1, Math.ceil(stop.retryAfterSecs / 60))} min.` : " Try again later.";
      return `${stop.message} Updating stopped.${wait}`;
    }
    case "allowance_used":
      return stop.message;
    case "no_key":
    case "refused":
      return `${stop.message} Updating stopped.`;
    default:
      return `${stop.message} Updating stopped; tickers that were already read are kept.`;
  }
}

export default function AssetFeedPage({ ctx }: { ctx: AddonContext }) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [watch, setWatch] = useState<WatchItem[]>([]);
  const [cache, setCache] = useState<CacheState>(emptyCache());
  const cacheRef = useRef<CacheState>(emptyCache());
  const [keySaved, setKeySaved] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sentiment, setSentiment] = useState<Record<string, SentimentView>>({});
  const [, setTick] = useState(0);

  const windowRef = useRef(DEFAULT_DAYS);

  useEffect(() => {
    let alive = true;
    (async () => {
      const now = Date.now();
      const [watchList, storedCache, saved, windowDays] = await Promise.all([
        loadWatchlist(ctx.api.storage),
        loadCache(ctx.api.storage),
        loadKeySaved(ctx.api.storage),
        loadWindow(ctx.api.storage, now),
      ]);
      if (!alive) return;
      windowRef.current = windowDays ?? DEFAULT_DAYS;
      cacheRef.current = storedCache;
      setWatch(watchList);
      setCache(storedCache);
      setKeySaved(saved);
      setBoot({ watch: watchList, cache: storedCache, keySaved: saved, windowDays: windowRef.current });
    })().catch((error: unknown) => {
      ctx.api.logger.error(`Could not read stored data: ${error instanceof Error ? error.message : String(error)}`);
      if (alive) setBoot({ watch: [], cache: emptyCache(), keySaved: false, windowDays: DEFAULT_DAYS });
    });
    return () => {
      alive = false;
    };
  }, [ctx]);

  const holdings = useQuery({
    queryKey: ["assetfeed", "holdings"],
    queryFn: () => loadAllHoldings(ctx.api),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const positions = useMemo(() => collectPositions(holdings.data ?? []), [holdings.data]);
  const watchRefs: TickerRef[] = useMemo(() => watch.map((w) => ({ assetClass: w.assetClass, identifier: w.identifier })), [watch]);

  // One entry per ticker, the hand-picked ones first so they are never crowded out by a large portfolio.
  const everything = useMemo(() => {
    const seen = new Set<string>();
    const list: TickerRef[] = [];
    for (const ref of [...watchRefs, ...positions]) {
      const key = tickerKey(ref);
      if (!seen.has(key)) {
        seen.add(key);
        list.push(ref);
      }
    }
    return list;
  }, [watchRefs, positions]);

  const stale = staleTickers(everything, cache, Date.now());
  const requestsNeeded = Math.min(stale.length, MAX_TICKERS_PER_REFRESH);
  const lastUpdated = everything.reduce<number | null>((latest, ref) => {
    const at = cache.entries[tickerKey(ref)]?.fetchedAt;
    return at !== undefined && (latest === null || at > latest) ? at : latest;
  }, null);

  const persistCache = useCallback(
    (next: CacheState) => {
      cacheRef.current = next;
      setCache(next);
      saveCache(ctx.api.storage, next).catch((error: unknown) =>
        ctx.api.logger.warn(`Could not store the cache: ${error instanceof Error ? error.message : String(error)}`),
      );
    },
    [ctx],
  );

  const update = async () => {
    setUpdating(true);
    setNotice(null);
    try {
      const before = Object.keys(cacheRef.current.entries).length;
      const result = await refreshTickers(ctx.api.network, everything, cacheRef.current, { now: Date.now, windowDays: windowRef.current });
      const keep = new Set(everything.map(tickerKey));
      persistCache(holdings.isSuccess ? pruneCache(result.cache, keep) : result.cache);
      if (result.windowDays !== windowRef.current) {
        windowRef.current = result.windowDays;
        void saveWindow(ctx.api.storage, result.windowDays, Date.now()).catch(() => undefined);
      }
      const read = Object.keys(result.cache.entries).length - before;
      if (result.stopped) {
        setNotice({ tone: "error", text: stopText(result.stopped) });
      } else {
        const parts = [`Updated ${Math.max(read, 0)} of ${result.requests} tickers asked about (${result.requests} ${result.requests === 1 ? "request" : "requests"} sent).`];
        if (result.deferred > 0) parts.push(`${result.deferred} more wait for the next update (up to ${MAX_TICKERS_PER_REFRESH} tickers per update).`);
        if (result.failed > 0) parts.push(`${result.failed} could not be read right now and will be tried again.`);
        if (result.windowDays < DEFAULT_DAYS) parts.push(`Your key covers ${result.windowDays} days of history, so "usual" is the average of the ${result.windowDays - 1} days before the last one.`);
        setNotice({ tone: "info", text: parts.join(" ") });
      }
    } catch (error) {
      ctx.api.logger.error(`Update failed: ${error instanceof Error ? error.message : String(error)}`);
      setNotice({ tone: "error", text: "The update failed unexpectedly. Try again." });
    } finally {
      setUpdating(false);
      setTick((n) => n + 1);
    }
  };

  const toggle = (ref: TickerRef) => {
    const key = tickerKey(ref);
    if (expanded === key) {
      setExpanded(null);
      return;
    }
    setExpanded(key);
    const known = cacheRef.current.entries[key]?.outcome.status;
    if (known === "not_listed" || known === "unsupported") return;
    const existing = sentiment[key];
    if (existing && existing.state !== "error") return;
    if (!keySaved) {
      setSentiment((s) => ({ ...s, [key]: { state: "error", message: "Add your AssetFeed API key to load sentiment." } }));
      return;
    }
    setSentiment((s) => ({ ...s, [key]: { state: "loading" } }));
    loadSentiment(ctx.api.network, ref, cacheRef.current, Date.now())
      .then((result) => {
        if (result.ok) {
          if (result.requested) persistCache(result.cache);
          setSentiment((s) => ({
            ...s,
            [key]: result.unmatched ? { state: "unmatched", kind: result.unmatched } : { state: "done", reading: { value: result.value, date: result.date } },
          }));
        } else {
          const wait = result.retryAfterSecs ? ` Try again in about ${Math.max(1, Math.ceil(result.retryAfterSecs / 60))} min.` : "";
          setSentiment((s) => ({ ...s, [key]: { state: "error", message: `${result.message}${wait}` } }));
        }
      })
      .catch(() => setSentiment((s) => ({ ...s, [key]: { state: "error", message: "Could not load sentiment right now." } })));
  };

  const saveKey = async (raw: string): Promise<boolean> => {
    const key = raw.trim();
    if (!key || /\s/.test(key) || key.length > 512) {
      setKeyError("That does not look like an API key. Paste it without spaces.");
      return false;
    }
    setKeyBusy(true);
    setKeyError(null);
    try {
      await ctx.api.secrets.set(SECRET_KEY, key);
      await markKeySaved(ctx.api.storage);
      setKeySaved(true);
      setNotice(null);
      setSentiment({});
      return true;
    } catch {
      // The message is not logged or shown: it could echo the key.
      setKeyError("Could not save the key in the system keychain.");
      return false;
    } finally {
      setKeyBusy(false);
    }
  };

  const removeKey = async () => {
    setKeyBusy(true);
    try {
      await ctx.api.secrets.delete(SECRET_KEY);
      await clearKeySaved(ctx.api.storage);
      setKeySaved(false);
      setNotice(null);
    } catch {
      setKeyError("Could not remove the key.");
    } finally {
      setKeyBusy(false);
    }
  };

  const addToWatch = (assetClass: AssetClass, raw: string): string | null => {
    const result = addWatchItem(watch, assetClass, raw);
    if (!result.ok) return result.error;
    setWatch(result.list);
    saveWatchlist(ctx.api.storage, result.list).catch(() => setNotice({ tone: "error", text: "Could not store the list." }));
    return null;
  };

  const removeFromWatch = (ref: TickerRef) => {
    const list = watch.filter((w) => !(w.assetClass === ref.assetClass && w.identifier === ref.identifier));
    setWatch(list);
    saveWatchlist(ctx.api.storage, list).catch(() => setNotice({ tone: "error", text: "Could not store the list." }));
  };

  if (!boot) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  const upToDate = everything.length > 0 && stale.length === 0;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">AssetFeed</h1>
          <p className="text-sm text-muted-foreground">How much your tickers are being talked about in social posts.</p>
        </div>
        <DataCredit ctx={ctx} />
      </header>

      <KeyCard saved={keySaved} busy={keyBusy} error={keyError} onSave={saveKey} onRemove={removeKey} />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void update()} disabled={!keySaved || updating || everything.length === 0 || upToDate}>
          {updating ? "Updating…" : upToDate ? "Up to date" : `Update data (${requestsNeeded} ${requestsNeeded === 1 ? "request" : "requests"})`}
        </Button>
        <span className="text-xs text-muted-foreground">
          {!keySaved
            ? "Add your API key to update."
            : lastUpdated !== null
              ? `Last updated ${formatMoment(lastUpdated)}. Answers are reused for a day.`
              : "Nothing has been requested yet. Updating sends one request per ticker."}
        </span>
      </div>

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={`rounded-md border px-3 py-2 text-sm ${notice.tone === "error" ? "border-destructive/40 text-destructive" : "text-muted-foreground"}`}
        >
          {notice.text}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        Counts are for the last whole day AssetFeed has published. The date is shown next to every number, because data can arrive a day late.
      </p>

      {holdings.isError ? (
        <p className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive" role="alert">
          Could not read your holdings from Wealthfolio.
        </p>
      ) : null}

      <TickerSection
        title="My positions"
        description="Stocks, ETFs and crypto held in any of your accounts, largest first."
        empty={holdings.isLoading ? "Reading your holdings…" : "No stocks, ETFs or crypto found in your accounts."}
        tickers={positions}
        cache={cache}
        expanded={expanded}
        sentiment={sentiment}
        onToggle={toggle}
      />

      <TickerSection
        title="Watchlist"
        description={`Tickers you follow without owning them. Up to ${MAX_WATCHLIST}.`}
        empty="Nothing here yet. Add a ticker below."
        tickers={watchRefs}
        cache={cache}
        expanded={expanded}
        sentiment={sentiment}
        onToggle={toggle}
        onRemove={removeFromWatch}
        footer={<WatchForm onAdd={addToWatch} />}
      />

      <footer className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
        <p>
          <DataCredit ctx={ctx} /> · Open a row to load its sentiment (0-100); that sends one extra request for that ticker.
        </p>
        <p>An independent add-on, not made by or connected with Wealthfolio. Post counts are not investment advice.</p>
      </footer>
    </div>
  );
}
