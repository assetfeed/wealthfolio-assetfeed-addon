import { describe, expect, it } from "vitest";
import { emptyCache, putOutcome } from "../src/lib/cache";
import { loadCache, saveCache, type StorageLike } from "../src/lib/storage";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: StorageLike = {
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => void data.set(key, value),
    delete: async (key) => void data.delete(key),
  };
  return { storage, data };
}

const old = JSON.stringify({ v: 1, entries: { "crypto:UNI": { fetchedAt: Date.now(), outcome: { status: "unsupported", matchedIdentifier: "x" } } }, sentiment: {} });

describe("stored answers", () => {
  it("are kept under cache.v3, and the older keys are removed and not read", async () => {
    const { storage, data } = memoryStorage({ "cache.v1": old, "cache.v2": old });
    const cache = await loadCache(storage);
    expect(cache).toEqual(emptyCache());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(data.has("cache.v1")).toBe(false);
    expect(data.has("cache.v2")).toBe(false);

    const next = putOutcome(emptyCache(), "stock:AAPL", { status: "no_data", message: "m" }, Date.now());
    await saveCache(storage, next);
    expect([...data.keys()]).toEqual(["cache.v3"]);
    expect((await loadCache(storage)).entries["stock:AAPL"]).toBeDefined();
  });
});
