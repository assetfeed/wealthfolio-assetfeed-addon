import { describe, expect, it } from "vitest";
import {
  addWatchItem,
  namesLookDifferent,
  classifyHolding,
  collectPositions,
  parseWatchlist,
  toIdentifier,
  type HoldingLike,
} from "../src/lib/tickers";

const holding = (symbol: string, over: Partial<NonNullable<HoldingLike["instrument"]>> = {}, value = 100, extra: Partial<HoldingLike> = {}): HoldingLike => ({
  holdingType: "security",
  assetKind: "INVESTMENT",
  instrument: { symbol, name: symbol + " Inc", instrumentType: "EQUITY", ...over },
  marketValue: { base: value, local: value },
  ...extra,
});
const type = (key: string, parentId: string | null = null) => ({ classifications: { assetType: { key, parentId } } });

describe("classifyHolding", () => {
  it("maps Wealthfolio asset types to AssetFeed classes", () => {
    expect(classifyHolding(holding("AAPL", type("STOCK_COMMON", "EQUITY_SECURITY")))).toBe("stock");
    expect(classifyHolding(holding("TSM", type("DEPOSITARY_RECEIPT", "EQUITY_SECURITY")))).toBe("stock");
    expect(classifyHolding(holding("SPY", type("ETF", "ETP")))).toBe("etf");
    expect(classifyHolding(holding("BTC-USD", { instrumentType: "CRYPTO" }))).toBe("crypto");
    expect(classifyHolding(holding("ETH-USD", { instrumentType: "CRYPTO", ...type("DIGITAL_ASSET") }))).toBe("crypto");
  });

  it("takes an unclassified equity as a stock", () => {
    expect(classifyHolding(holding("MSFT"))).toBe("stock");
  });

  it("skips what AssetFeed does not cover", () => {
    expect(classifyHolding(holding("BND", type("BOND_GOVERNMENT", "DEBT_SECURITY"), 1, {}))).toBeNull();
    expect(classifyHolding(holding("VFIAX", type("FUND_MUTUAL", "FUND")))).toBeNull();
    expect(classifyHolding(holding("BAC-PL", type("STOCK_PREFERRED", "EQUITY_SECURITY")))).toBeNull();
    expect(classifyHolding(holding("EURUSD=X", { instrumentType: "FX" }))).toBeNull();
    expect(classifyHolding({ holdingType: "cash", instrument: null })).toBeNull();
    expect(classifyHolding(holding("HOUSE", {}, 1, { holdingType: "AlternativeAsset" }))).toBeNull();
    expect(classifyHolding(holding("X", {}, 1, { assetKind: "PROPERTY" }))).toBeNull();
    expect(classifyHolding({ holdingType: "security", instrument: { symbol: "" } })).toBeNull();
  });
});

describe("toIdentifier", () => {
  it("writes share classes the AssetFeed way", () => {
    expect(toIdentifier("stock", "BRK-B")).toBe("BRK.B");
    expect(toIdentifier("stock", "brk.b")).toBe("BRK.B");
    expect(toIdentifier("etf", " spy ")).toBe("SPY");
  });
  it("drops the quote currency of crypto pairs", () => {
    expect(toIdentifier("crypto", "BTC-USD")).toBe("BTC");
    expect(toIdentifier("crypto", "eth/usdt")).toBe("ETH");
    expect(toIdentifier("crypto", "$sol")).toBe("SOL");
  });
  it("rejects things that are not tickers", () => {
    expect(toIdentifier("stock", "")).toBeNull();
    expect(toIdentifier("stock", "A B")).toBeNull();
    expect(toIdentifier("stock", "apple&x=1")).toBeNull();
    expect(toIdentifier("stock", "WAYTOOLONGTICKERSYMBOL")).toBeNull();
  });
});

describe("collectPositions", () => {
  it("merges the same ticker held in several accounts and orders by total value", () => {
    const list = collectPositions([
      holding("AAPL", {}, 100),
      holding("NVDA", {}, 250),
      holding("AAPL", {}, 200),
      holding("BTC-USD", { instrumentType: "CRYPTO" }, 10),
      holding("BND", type("BOND_GOVERNMENT"), 9999),
    ]);
    expect(list.map((t) => `${t.assetClass}:${t.identifier}`)).toEqual(["stock:AAPL", "stock:NVDA", "crypto:BTC"]);
  });

  it("copes with missing values and string amounts", () => {
    const list = collectPositions([
      { ...holding("AAA"), marketValue: null },
      { ...holding("BBB"), marketValue: { base: "12.5" } },
    ]);
    expect(list.map((t) => t.identifier)).toEqual(["BBB", "AAA"]);
  });
});

describe("watchlist", () => {
  it("adds, rejects duplicates and bad input, and caps the size", () => {
    let r = addWatchItem([], "stock", "nvda");
    expect(r).toEqual({ ok: true, list: [{ assetClass: "stock", identifier: "NVDA" }] });
    if (!r.ok) throw new Error();
    expect(addWatchItem(r.list, "stock", "NVDA").ok).toBe(false);
    expect(addWatchItem(r.list, "etf", "NVDA").ok).toBe(true);
    expect(addWatchItem(r.list, "stock", "???").ok).toBe(false);
    const full = Array.from({ length: 15 }, (_, i) => ({ assetClass: "stock" as const, identifier: `T${i}` }));
    expect(addWatchItem(full, "stock", "ONEMORE").ok).toBe(false);
  });

  it("reads stored data defensively", () => {
    expect(parseWatchlist(null)).toEqual([]);
    expect(parseWatchlist("not json")).toEqual([]);
    expect(parseWatchlist("{}")).toEqual([]);
    expect(
      parseWatchlist(JSON.stringify([{ assetClass: "stock", identifier: "aapl" }, { assetClass: "bonds", identifier: "X" }, { assetClass: "stock", identifier: "AAPL" }, 7, null])),
    ).toEqual([{ assetClass: "stock", identifier: "AAPL" }]);
  });
});

describe("namesLookDifferent", () => {
  it("accepts the same company written differently", () => {
    expect(namesLookDifferent("NVIDIA Corporation", "NVIDIA Corp")).toBe(false);
    expect(namesLookDifferent("State Street SPDR S&P 500 ETF Trust", "SPDR S&P 500 ETF Trust")).toBe(false);
    expect(namesLookDifferent("Berkshire Hathaway Inc.", "Berkshire Hathaway Inc. Class B")).toBe(false);
    expect(namesLookDifferent("Bitcoin USD", "Bitcoin")).toBe(false);
  });
  it("flags a different company", () => {
    expect(namesLookDifferent("Vodafone Group Plc", "Vodacom Holdings")).toBe(true);
    expect(namesLookDifferent("Apple Inc.", "Applied Materials")).toBe(true);
  });
  it("does not judge names without words", () => {
    expect(namesLookDifferent("Inc", "Apple")).toBe(false);
  });
});
