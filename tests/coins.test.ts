import { describe, expect, it } from "vitest";
import { COIN_SLUGS, hasKnownSlug, isUnsupportedCoin, lookupIdentifier, stripCoinNumber } from "../src/lib/coins";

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
      SHIB: "shiba-inu",
      UNI: "uniswap",
      ATOM: "cosmos",
      XLM: "stellar",
      HBAR: "hedera",
      NEAR: "near-protocol",
      APT: "aptos",
      ARB: "arbitrum",
      OP: "optimism-ethereum",
      ETC: "ethereum-classic",
      FIL: "filecoin",
      ICP: "internet-computer",
      XMR: "monero",
      POL: "polygon-ecosystem-token",
      MATIC: "polygon-ecosystem-token",
      TON: "gram",
      USDT: "tether",
      USDC: "usd-coin",
    });
  });

  it("asks for known coins by slug and everything else by ticker", () => {
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "BTC" })).toBe("bitcoin");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "dot" })).toBe("polkadot-new");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "PEPE" })).toBe("PEPE");
    expect(lookupIdentifier({ assetClass: "stock", identifier: "BRK.B" })).toBe("BRK.B");
  });

  it("asks for TON as gram (the ticker TON returns another token) and for POL and MATIC as one coin", () => {
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "TON" })).toBe("gram");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "UNI" })).toBe("uniswap");
    expect(lookupIdentifier({ assetClass: "crypto", identifier: "MATIC" })).toBe(lookupIdentifier({ assetClass: "crypto", identifier: "POL" }));
    expect(isUnsupportedCoin({ assetClass: "crypto", identifier: "TON" })).toBe(false);
  });

  it("strips 3 to 6 digits only from the letters of a coin in the table", () => {
    expect(stripCoinNumber("UNI7083")).toBe("UNI");
    expect(stripCoinNumber("TON11419")).toBe("TON");
    expect(stripCoinNumber("APT21794")).toBe("APT");
    expect(stripCoinNumber("PEPE24478")).toBe("PEPE24478");
    expect(stripCoinNumber("UNI12")).toBe("UNI12");
    expect(stripCoinNumber("UNI1234567")).toBe("UNI1234567");
    expect(stripCoinNumber("CONSTRUCTOR123")).toBe("CONSTRUCTOR123");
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
