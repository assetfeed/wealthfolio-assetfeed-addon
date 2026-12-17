import type { TickerRef } from "./types";

/**
 * AssetFeed names a coin by a slug, and answers with that slug as `data.asset.identifier`
 * (asking for BTC gives "bitcoin"). These coins are asked for by slug; the user still sees the ticker.
 */
export const COIN_SLUGS: Readonly<Record<string, string>> = {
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
  // AssetFeed lists Toncoin as "Gram (prev. Toncoin)"; asking by the ticker TON returns another token.
  TON: "gram",
  USDT: "tether",
  USDC: "usd-coin",
};

type Ref = Pick<TickerRef, "assetClass" | "identifier">;

const NUMBERED_TICKER = /^([A-Z]+)\d{3,6}$/;

/**
 * Yahoo writes some coins with a number, `UNI7083-USD`, `TON11419-USD`. When the symbol is letters plus
 * 3 to 6 digits and the letters are a coin in the table, the letters are the ticker. Anything else is returned as it is.
 */
export function stripCoinNumber(symbol: string): string {
  const letters = NUMBERED_TICKER.exec(symbol)?.[1];
  return letters !== undefined && Object.prototype.hasOwnProperty.call(COIN_SLUGS, letters) ? letters : symbol;
}

/** True for a coin whose slug is known here. */
export function hasKnownSlug(ref: Ref): boolean {
  return ref.assetClass === "crypto" && Object.prototype.hasOwnProperty.call(COIN_SLUGS, ref.identifier.toUpperCase());
}

/**
 * The identifier sent to AssetFeed, and the one its answer must carry back.
 * Stocks and ETFs: the ticker. Known coins: the slug. Other coins: the ticker, answer checked as usual.
 */
export function lookupIdentifier(ref: Ref): string {
  return hasKnownSlug(ref) ? COIN_SLUGS[ref.identifier.toUpperCase()] : ref.identifier;
}

/** A coin outside the table whose answer did not match what was asked: this add-on does not know its name at AssetFeed, so it cannot ask for it. */
export function isUnsupportedCoin(ref: Ref): boolean {
  return ref.assetClass === "crypto" && !hasKnownSlug(ref);
}
