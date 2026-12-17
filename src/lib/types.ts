export type AssetClass = "stock" | "etf" | "crypto";

export const ASSET_CLASSES: readonly AssetClass[] = ["stock", "etf", "crypto"];

export type TickerSource = "position" | "watch";

/** One ticker to look up at AssetFeed. */
export interface TickerRef {
  assetClass: AssetClass;
  /** The identifier sent to AssetFeed, for example `AAPL`, `BRK.B` or `BTC`. */
  identifier: string;
  /** Display name known to Wealthfolio, when there is one. */
  name?: string;
}

export interface SeriesPoint {
  /** Calendar day, `YYYY-MM-DD`. */
  date: string;
  value: number | null;
}

export interface ParsedChart {
  identifier: string;
  name: string | null;
  series: SeriesPoint[];
}

export interface MentionStats {
  /** The most recent day in the series. */
  lastDate: string;
  lastValue: number;
  /** Mean of the days before `lastDate`; null when there are none. */
  baselineAvg: number | null;
  /** How many earlier days the mean is built from. */
  baselineDays: number;
  baselineFrom: string | null;
  baselineTo: string | null;
  /** lastValue / baselineAvg, null when the average is zero or missing. */
  ratio: number | null;
  /** More posts than usual: at least 2x the average and at least 20 posts. */
  elevated: boolean;
}

export type TickerOutcome =
  | { status: "ok"; identifier: string; name: string | null; stats: MentionStats }
  | { status: "not_listed"; matchedIdentifier: string | null }
  /** A coin AssetFeed answered for with a different identifier than asked: not covered yet. */
  | { status: "unsupported"; matchedIdentifier: string | null }
  | { status: "no_data"; message: string };

export interface SentimentReading {
  fetchedAt: number;
  /** Null when the latest days had too few posts to tell. */
  value: number | null;
  date: string | null;
}

export interface CacheEntry {
  fetchedAt: number;
  outcome: TickerOutcome;
}

export interface CacheState {
  v: 1;
  entries: Record<string, CacheEntry>;
  /** Sentiment readings, kept apart because they are fetched on click, not by the update. */
  sentiment: Record<string, SentimentReading>;
}

export interface WatchItem {
  assetClass: AssetClass;
  identifier: string;
}
