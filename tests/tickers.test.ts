import { describe, expect, it } from "vitest";
import {
  addWatchItem,
  matchHint,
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
  it("drops the number Yahoo adds to some coins, only for coins in the table", () => {
    expect(toIdentifier("crypto", "UNI7083-USD")).toBe("UNI");
    expect(toIdentifier("crypto", "TON11419-USD")).toBe("TON");
    expect(toIdentifier("crypto", "APT21794-USD")).toBe("APT");
    expect(toIdentifier("crypto", "uni7083")).toBe("UNI");
    expect(toIdentifier("crypto", "MATIC3890-USD")).toBe("MATIC");
    expect(toIdentifier("crypto", "UNI123456")).toBe("UNI"); // 6 digits
    expect(toIdentifier("crypto", "UNI123")).toBe("UNI"); // 3 digits
  });
  it("leaves every other ticker as it is", () => {
    expect(toIdentifier("crypto", "PEPE24478-USD")).toBe("PEPE24478"); // letters not in the table
    expect(toIdentifier("crypto", "UNI12")).toBe("UNI12"); // too few digits
    expect(toIdentifier("crypto", "UNI1234567")).toBe("UNI1234567"); // too many digits
    expect(toIdentifier("crypto", "UNI7083X")).toBe("UNI7083X");
    expect(toIdentifier("crypto", "UNI")).toBe("UNI");
    expect(toIdentifier("crypto", "UNI.7083")).toBe("UNI.7083");
    expect(toIdentifier("stock", "UNI7083")).toBe("UNI7083"); // not crypto
    expect(toIdentifier("etf", "TON11419")).toBe("TON11419");
    expect(toIdentifier("stock", "BRK-B")).toBe("BRK.B");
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

describe("coins held under a numbered Yahoo symbol", () => {
  it("are listed under the plain ticker and merged with the same coin held without a number", () => {
    const list = collectPositions([
      holding("UNI7083-USD", { instrumentType: "CRYPTO", name: "Uniswap USD" }, 50),
      holding("TON11419-USD", { instrumentType: "CRYPTO", name: "Toncoin USD" }, 30),
      holding("TON-USD", { instrumentType: "CRYPTO", name: "Toncoin USD" }, 5),
      holding("PEPE24478-USD", { instrumentType: "CRYPTO", name: "Pepe USD" }, 1),
    ]);
    expect(list.map((t) => `${t.assetClass}:${t.identifier}`)).toEqual(["crypto:UNI", "crypto:TON", "crypto:PEPE24478"]);
  });
  it("can be put on the watchlist with the number", () => {
    expect(addWatchItem([], "crypto", "APT21794-USD")).toEqual({ ok: true, list: [{ assetClass: "crypto", identifier: "APT" }] });
  });
});

describe("matchHint", () => {
  const coin = (identifier: string, name?: string) => ({ assetClass: "crypto" as const, identifier, ...(name ? { name } : {}) });

  it("warns for TON when Wealthfolio calls it 'TON Token USD' and AssetFeed 'Gram (prev. Toncoin)'", () => {
    expect(matchHint(coin("TON", "TON Token USD"), "Gram (prev. Toncoin)")).toBe(
      "Matched by ticker. Wealthfolio calls it \u201cTON Token USD\u201d: check it is the same coin.",
    );
  });
  it("stays quiet for Toncoin USD, Bitcoin USD and USD Coin USD", () => {
    expect(matchHint(coin("TON", "Toncoin USD"), "Gram (prev. Toncoin)")).toBeNull();
    expect(matchHint(coin("BTC", "Bitcoin USD"), "Bitcoin")).toBeNull();
    expect(matchHint(coin("USDC", "USD Coin USD"), "USD Coin")).toBeNull();
    expect(matchHint(coin("USDC", "USD Coin USD"), "USDC")).toBeNull(); // whichever way AssetFeed names it, the slug usd-coin agrees
  });
  it("warns for a coin from the table whose names have nothing in common", () => {
    expect(matchHint(coin("UNI", "Unilever Token USD"), "Uniswap")).toMatch(/same coin\.$/);
  });
  it("says company for stocks and keeps judging them as before", () => {
    expect(matchHint({ assetClass: "stock", identifier: "VOD", name: "Vodafone Group Plc" }, "Vodacom Holdings")).toMatch(/same company\.$/);
    expect(matchHint({ assetClass: "stock", identifier: "AAPL", name: "Apple Inc." }, "Apple Inc.")).toBeNull();
  });
  it("has nothing to say without both names", () => {
    expect(matchHint(coin("TON"), "Gram")).toBeNull();
    expect(matchHint(coin("TON", "TON Token USD"), null)).toBeNull();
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
