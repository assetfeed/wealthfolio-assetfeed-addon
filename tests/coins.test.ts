import { describe, expect, it } from "vitest";
import { COIN_SLUGS, hasKnownSlug, isUnsupportedCoin, lookupIdentifier } from "../src/lib/coins";

describe("coin slugs", () => {
  it("holds exactly the agreed table", () => {
    expect(COIN_SLUGS).toEqual({
      BTC: "bitcoin",
      ETH: "ethereum",
      SOL: "solana",
      DOGE: "dogecoin",
      ADA: "cardano",
      TRX: "tron",
      XRP: "xrp",
      BNB: "bnb",
      LINK: "chainlink",
      AVAX: "avalanche",
      DOT: "polkadot-new",
      LTC: "litecoin",
      BCH: "bitcoin-cash",
    });
  });

  it("asks for known coins by slug and everything else by ticker", () => {
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "BTC" })).toBe("bitcoin");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "dot" })).toBe("polkadot-new");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "PEPE" })).toBe("PEPE");
    expect(lookupIdentifier({ assetClass: "stock", identifier: "BRK.B" })).toBe("BRK.B");
  });

  it("never turns a stock or ETF into a coin, even when the ticker equals a coin's", () => {
    expect(lookupIdentifier({ assetClass: "stock", identifier: "LINK" })).toBe("LINK");
    expect(lookupIdentifier({ assetClass: "etf", identifier: "BTC" })).toBe("BTC");
    expect(hasKnownSlug({ assetClass: "stock", identifier: "BTC" })).toBe(false);
    expect(isUnsupportedCoin({ assetClass: "stock", identifier: "ZZZ" })).toBe(false);
  });

  it("does not read inherited object keys as coins", () => {
    expect(hasKnownSlug({ assetClass: "crypto", identifier: "constructor" })).toBe(false);
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "toString" })).toBe("toString");
  });
});
