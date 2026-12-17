import type { HoldingLike } from "./tickers";

/** The slice of the host API used to read holdings. */
export interface HoldingsSource {
  accounts: { getAll(): Promise<{ id: string; isActive?: boolean | null; isArchived?: boolean | null }[]> };
  portfolio: { getHoldings(accountId: string): Promise<unknown[]> };
}

/**
 * Holdings of every active account. Reading account by account works on every Wealthfolio
 * release that has add-ons; the "all accounts" scope exists only in the newest ones.
 * An account that cannot be read is skipped, but if none can be read the error is passed on.
 */
export async function loadAllHoldings(api: HoldingsSource): Promise<HoldingLike[]> {
  const accounts = (await api.accounts.getAll()).filter((a) => a.isActive !== false && a.isArchived !== true);
  const results = await Promise.allSettled(accounts.map((a) => api.portfolio.getHoldings(a.id)));
  const holdings: HoldingLike[] = [];
  let firstError: unknown;
  let ok = 0;
  for (const result of results) {
    if (result.status === "fulfilled") {
      ok += 1;
      holdings.push(...(result.value as HoldingLike[]));
    } else {
      firstError ??= result.reason;
    }
  }
  if (accounts.length > 0 && ok === 0) throw firstError instanceof Error ? firstError : new Error("Could not read holdings.");
  return holdings;
}
