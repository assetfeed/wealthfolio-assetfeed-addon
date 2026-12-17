import { describe, expect, it } from "vitest";
import { loadAllHoldings } from "../src/lib/holdings";

const holding = (symbol: string) => ({ instrument: { symbol } });

describe("loadAllHoldings", () => {
  it("reads every active account and skips inactive and archived ones", async () => {
    const asked: string[] = [];
    const out = await loadAllHoldings({
      accounts: {
        getAll: async () => [
          { id: "a", isActive: true },
          { id: "b", isActive: false },
          { id: "c", isArchived: true },
          { id: "d" },
        ],
      },
      portfolio: { getHoldings: async (id) => (asked.push(id), [holding(id.toUpperCase())]) },
    });
    expect(asked).toEqual(["a", "d"]);
    expect(out).toHaveLength(2);
  });

  it("skips an account that fails while others work", async () => {
    const out = await loadAllHoldings({
      accounts: { getAll: async () => [{ id: "a" }, { id: "b" }] },
      portfolio: { getHoldings: async (id) => { if (id === "a") throw new Error("boom"); return [holding("X")]; } },
    });
    expect(out).toHaveLength(1);
  });

  it("passes the error on when no account can be read", async () => {
    await expect(
      loadAllHoldings({
        accounts: { getAll: async () => [{ id: "a" }] },
        portfolio: { getHoldings: async () => { throw new Error("denied"); } },
      }),
    ).rejects.toThrow("denied");
  });

  it("returns nothing for no accounts", async () => {
    expect(await loadAllHoldings({ accounts: { getAll: async () => [] }, portfolio: { getHoldings: async () => [] } })).toEqual([]);
  });
});
