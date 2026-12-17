import { COIN_SLUGS, hasKnownSlug, stripCoinNumber } from "./coins";
import type { AssetClass, TickerRef, WatchItem } from "./types";

/**
 * The parts of a Wealthfolio holding this add-on reads. Declared structurally because the
 * host sends a few fields (`instrumentType`) that the SDK typings do not list.
 */
export interface HoldingLike {
  holdingType?: string | null;
  assetKind?: string | null;
  instrument?: {
    symbol?: string | null;
    name?: string | null;
    instrumentType?: string | null;
    classifications?: {
      assetType?: { key?: string | null; parentId?: string | null } | null;
    } | null;
  } | null;
  marketValue?: { base?: number | string | null; local?: number | string | null } | null;
}

/** Fiat and stablecoin quote suffixes of crypto pairs such as `BTC-USD`. */
const QUOTE_SUFFIX = /[-/](USD|USDT|USDC|EUR|GBP|CAD|AUD|JPY|CHF)$/;
const IDENTIFIER_PATTERN = /^[A-Z0-9][A-Z0-9.]{0,14}$/;

export function tickerKey(ref: { assetClass: AssetClass; identifier: string }): string {
  return `${ref.assetClass}:${ref.identifier}`;
}

/** Which AssetFeed class a holding belongs to, or null for things AssetFeed does not cover. */
export function classifyHolding(holding: HoldingLike): AssetClass | null {
  if (holding.holdingType && holding.holdingType.toLowerCase() !== "security") return null;
  if (holding.assetKind && holding.assetKind !== "INVESTMENT") return null;
  const instrument = holding.instrument;
  if (!instrument?.symbol) return null;

  const type = instrument.instrumentType ?? null;
  const key = instrument.classifications?.assetType?.key ?? null;
  const parent = instrument.classifications?.assetType?.parentId ?? null;

  if (type === "CRYPTO" || key === "DIGITAL_ASSET" || parent === "DIGITAL_ASSET") return "crypto";
  if (key === "ETF") return "etf";
  if (
    key === "EQUITY_SECURITY" ||
    key === "STOCK_COMMON" ||
    key === "DEPOSITARY_RECEIPT" ||
    parent === "EQUITY_SECURITY"
  ) {
    // Preferred shares, warrants and the like are not what AssetFeed lists as stocks.
    return key === "STOCK_PREFERRED" || key === "EQUITY_WARRANT_RIGHT" || key === "PARTNERSHIP_UNIT"
      ? null
      : "stock";
  }
  // Nothing classified yet: a plain equity instrument is looked up as a stock.
  if (!key && type === "EQUITY") return "stock";
  return null;
}

/**
 * Turns a symbol as Wealthfolio or the user writes it into the identifier AssetFeed uses.
 * `BRK-B` -> `BRK.B` (a share class), `BTC-USD` -> `BTC`, `UNI7083-USD` -> `UNI`, `$aapl` -> `AAPL`. Null when it cannot be a ticker.
 */
export function toIdentifier(assetClass: AssetClass, raw: string): string | null {
  let symbol = raw.trim().replace(/^[$#]/, "").toUpperCase();
  if (assetClass === "crypto") {
    symbol = stripCoinNumber(symbol.replace(QUOTE_SUFFIX, ""));
  } else {
    symbol = symbol.replace(/-([A-Z])$/, ".$1");
  }
  return IDENTIFIER_PATTERN.test(symbol) ? symbol : null;
}

function marketValue(holding: HoldingLike): number {
  const raw = holding.marketValue?.base ?? holding.marketValue?.local ?? 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Unique tickers of all holdings, largest position first. The same ticker held in several
 * accounts is one entry; its value is the sum, so the order reflects the whole portfolio.
 */
export function collectPositions(holdings: HoldingLike[]): TickerRef[] {
  const found = new Map<string, TickerRef & { value: number }>();
  for (const holding of holdings) {
    const assetClass = classifyHolding(holding);
    if (!assetClass || !holding.instrument?.symbol) continue;
    const identifier = toIdentifier(assetClass, holding.instrument.symbol);
    if (!identifier) continue;
    const key = tickerKey({ assetClass, identifier });
    const value = marketValue(holding);
    const existing = found.get(key);
    if (existing) {
      existing.value += value;
    } else {
      found.set(key, { assetClass, identifier, name: holding.instrument.name ?? undefined, value });
    }
  }
  return [...found.values()]
    .sort((a, b) => b.value - a.value || a.identifier.localeCompare(b.identifier))
    .map(({ assetClass, identifier, name }) => ({ assetClass, identifier, ...(name ? { name } : {}) }));
}

export const MAX_WATCHLIST = 15;

export type WatchAddResult =
  | { ok: true; list: WatchItem[] }
  | { ok: false; error: string };

export function addWatchItem(list: WatchItem[], assetClass: AssetClass, raw: string): WatchAddResult {
  const identifier = toIdentifier(assetClass, raw);
  if (!identifier) return { ok: false, error: "That does not look like a ticker. Use letters and digits, for example AAPL or BTC." };
  if (list.some((item) => item.assetClass === assetClass && item.identifier === identifier)) {
    return { ok: false, error: `${identifier} is already on the list.` };
  }
  if (list.length >= MAX_WATCHLIST) {
    return { ok: false, error: `The list holds up to ${MAX_WATCHLIST} tickers.` };
  }
  return { ok: true, list: [...list, { assetClass, identifier }] };
}

/** Reads the stored list defensively: storage is user-visible and may have been edited or come from an older version. */
export function parseWatchlist(raw: string | null): WatchItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const list: WatchItem[] = [];
    for (const item of data) {
      if (!item || typeof item !== "object") continue;
      const { assetClass, identifier } = item as Record<string, unknown>;
      if ((assetClass !== "stock" && assetClass !== "etf" && assetClass !== "crypto") || typeof identifier !== "string") continue;
      const clean = toIdentifier(assetClass, identifier);
      if (clean && !list.some((x) => x.assetClass === assetClass && x.identifier === clean)) {
        list.push({ assetClass, identifier: clean });
      }
    }
    return list.slice(0, MAX_WATCHLIST);
  } catch {
    return [];
  }
}

const NAME_NOISE = new Set([
  "inc", "corp", "corporation", "co", "company", "ltd", "limited", "plc", "sa", "se", "ag", "nv", "the", "group", "holdings",
  "holding", "class", "ordinary", "shares", "share", "etf", "trust", "fund", "usd", "adr", "ads", "and", "of", "lp", "llc",
]);

function nameWords(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 1 && !NAME_NOISE.has(word)),
  );
}

/**
 * True when two company names share no meaningful word. AssetFeed matches by ticker, and the
 * same ticker can belong to different companies on different exchanges, so a clear mismatch is flagged.
 * Names that carry no meaningful word at all are not judged.
 */
export function namesLookDifferent(a: string, b: string): boolean {
  const wordsA = nameWords(a);
  const wordsB = nameWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return false;
  for (const word of wordsA) if (wordsB.has(word)) return false;
  return true;
}

/**
 * Hint shown under a row when the name Wealthfolio has for a holding looks unrelated to the name AssetFeed answered with,
 * or null when the names agree. A coin from the table is matched by its slug, so the slug's words count as part of the
 * AssetFeed name: "Bitcoin USD", "Toncoin USD" and "USD Coin USD" pass, "TON Token USD" against "Gram (prev. Toncoin)" does not.
 */
export function matchHint(ref: TickerRef, assetfeedName: string | null | undefined): string | null {
  if (!ref.name || !assetfeedName) return null;
  const known = hasKnownSlug(ref);
  const theirs = known ? `${assetfeedName} ${COIN_SLUGS[ref.identifier.toUpperCase()].replace(/-/g, " ")}` : assetfeedName;
  if (!namesLookDifferent(ref.name, theirs)) return null;
  return `Matched by ticker. Wealthfolio calls it \u201c${ref.name}\u201d: check it is the same ${ref.assetClass === "crypto" ? "coin" : "company"}.`;
}
