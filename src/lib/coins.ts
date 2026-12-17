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
};

type Ref = Pick<TickerRef, "assetClass" | "identifier">;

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

/** A coin outside the table whose answer did not match what was asked: AssetFeed does not cover it yet. */
export function isUnsupportedCoin(ref: Ref): boolean {
  return ref.assetClass === "crypto" && !hasKnownSlug(ref);
}
