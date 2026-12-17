import { describe, expect, it } from "vitest";
import {
  allowanceMessage,
  buildUrl,
  fetchChart,
  interpretResponse,
  isDifferentAsset,
  isFatal,
  parseChartResponse,
  parsePlanLimitDays,
  SECRET_KEY,
  type NetworkLike,
} from "../src/lib/api";

const ok = (identifier: string, series: unknown[], name: unknown = "Apple Inc.") =>
  JSON.stringify({ success: true, data: { asset: { class: "stock", identifier, name }, kind: "mentions", unit: "mentions per day", days: 7, series }, meta: null });
const err = (code: string, message: string) => JSON.stringify({ success: false, error: { code, message } });
const res = (status: number, body: string, headers: Record<string, string> = {}) => ({ status, headers, body });

describe("buildUrl", () => {
  it("asks for one class, one identifier, one kind", () => {
    expect(buildUrl({ assetClass: "stock", identifier: "AAPL" }, "mentions", 7)).toBe(
      "https://api.assetfeed.com/api/v2/get_chart_data?class=stock&identifier=AAPL&kind=mentions&days=7",
    );
    expect(buildUrl({ assetClass: "crypto", identifier: "BTC" }, "index", 3)).toContain("class=crypto&identifier=bitcoin&kind=index&days=3");
    expect(buildUrl({ assetClass: "crypto", identifier: "PEPE" }, "mentions", 7)).toContain("class=crypto&identifier=PEPE&kind=mentions&days=7");
    expect(buildUrl({ assetClass: "etf", identifier: "SPY" }, "mentions", 7)).toContain("class=etf&identifier=SPY&");
  });
  it("encodes identifiers", () => {
    expect(buildUrl({ assetClass: "stock", identifier: "A&B" }, "mentions", 7)).toContain("identifier=A%26B");
  });
});

describe("parseChartResponse", () => {
  it("reads the documented shape", () => {
    const chart = parseChartResponse(ok("AAPL", [{ date: "2026-12-15", value: 31 }, { date: "2026-12-16T00:00:00Z", value: null }]));
    expect(chart).toEqual({
      identifier: "AAPL",
      name: "Apple Inc.",
      series: [{ date: "2026-12-15", value: 31 }, { date: "2026-12-16", value: null }],
    });
  });
  it("accepts a missing name", () => {
    expect(parseChartResponse(ok("AAPL", [], null))?.name).toBeNull();
  });
  it("rejects anything else", () => {
    expect(parseChartResponse("<html>")).toBeNull();
    expect(parseChartResponse("[]")).toBeNull();
    expect(parseChartResponse(JSON.stringify({ data: {} }))).toBeNull();
    expect(parseChartResponse(JSON.stringify({ data: { asset: {}, series: [] } }))).toBeNull();
    expect(parseChartResponse(ok("AAPL", [{ date: "soon", value: 1 }]))).toBeNull();
    expect(parseChartResponse(ok("AAPL", [{ date: "2026-12-15", value: "12" }]))).toBeNull();
  });
});

describe("isDifferentAsset", () => {
  it("compares identifiers without case", () => {
    expect(isDifferentAsset("AAPL", "aapl")).toBe(false);
    expect(isDifferentAsset("APLE", "AAPL")).toBe(true);
    expect(isDifferentAsset("BRK.B", "BRK.B")).toBe(false);
  });
});

describe("interpretResponse", () => {
  it("200 with data", () => {
    const r = interpretResponse(res(200, ok("AAPL", [{ date: "2026-12-15", value: 5 }])));
    expect(r.ok).toBe(true);
  });
  it("200 with a broken body is a bad response", () => {
    const r = interpretResponse(res(200, "oops"));
    expect(r).toMatchObject({ ok: false, kind: "bad_response" });
  });
  it("401, 403 and 429 are told apart", () => {
    expect(interpretResponse(res(401, err("unauthenticated", "x")))).toMatchObject({ ok: false, kind: "unauthorized" });
    expect(interpretResponse(res(403, err("forbidden", "Nope")))).toMatchObject({ ok: false, kind: "forbidden" });
    expect(interpretResponse(res(429, "", { "Retry-After": "120" }))).toMatchObject({ ok: false, kind: "rate_limited", retryAfterSecs: 120 });
    expect(interpretResponse(res(429, ""))).toMatchObject({ ok: false, kind: "rate_limited", retryAfterSecs: undefined });
  });
  it("429 with credits_exhausted or insufficient_credits is the used-up allowance, with the date from resets_at", () => {
    const body = (code: string, extra: Record<string, unknown> = {}) => JSON.stringify({ success: false, error: { code, message: "x", ...extra } });
    const text = "The monthly request allowance for this key is used up. It resets on 1 Jan 2027.";
    expect(interpretResponse(res(429, body("credits_exhausted", { resets_at: "2027-01-01T00:00:00Z" })))).toMatchObject({ ok: false, kind: "allowance_used", status: 429, message: text });
    expect(interpretResponse(res(429, body("insufficient_credits", { resets_at: "2027-01-01T00:00:00Z" })))).toMatchObject({ kind: "allowance_used", message: text });
    expect(interpretResponse(res(429, body("credits_exhausted", { resets_at: "2027-02-01T00:00:00+03:00" })))).toMatchObject({ message: expect.stringContaining("1 Feb 2027") });
    expect(allowanceMessage(null)).toBe("The monthly request allowance for this key is used up.");
    expect(allowanceMessage("soon")).toBe("The monthly request allowance for this key is used up.");
    expect(isFatal("allowance_used")).toBe(true);
    expect(interpretResponse(res(429, body("credits_exhausted")))).toMatchObject({ kind: "allowance_used", message: "The monthly request allowance for this key is used up." });
  });
  it("other 429 answers stay rate_limited, even with unrelated codes", () => {
    expect(interpretResponse(res(429, err("rate_limited", "x"), { "Retry-After": "30" }))).toMatchObject({ kind: "rate_limited", retryAfterSecs: 30 });
    expect(interpretResponse(res(429, err("too_many_requests", "x")))).toMatchObject({ kind: "rate_limited" });
  });
  it("403 tier_restricted carries the plan limit", () => {
    const msg = "Your Free plan includes up to 3 days of history; you asked for 7. Request 3 days, upgrade your plan, or email x for longer history.";
    expect(interpretResponse(res(403, err("tier_restricted", msg)))).toMatchObject({ ok: false, kind: "tier_restricted", limitDays: 3 });
  });
  it("422 is no data", () => {
    expect(interpretResponse(res(422, err("unavailable", "No stock found for identifier: ZZZZ")))).toMatchObject({ ok: false, kind: "no_data" });
  });
  it("anything else is a server problem", () => {
    expect(interpretResponse(res(500, ""))).toMatchObject({ ok: false, kind: "server", status: 500 });
    expect(interpretResponse(res(503, err("temporarily_unavailable", "x")))).toMatchObject({ ok: false, kind: "server" });
  });
});

describe("parsePlanLimitDays", () => {
  it("finds the number or gives up", () => {
    expect(parsePlanLimitDays("Your Lite plan includes up to 7 days of history")).toBe(7);
    expect(parsePlanLimitDays("something else")).toBeUndefined();
    expect(parsePlanLimitDays(null)).toBeUndefined();
  });
});

describe("fetchChart", () => {
  it("sends the key only as brokered bearer auth, never in headers or the URL", async () => {
    let seen: Parameters<NetworkLike["request"]>[0] | undefined;
    const network: NetworkLike = {
      request: async (req) => {
        seen = req;
        return res(200, ok("AAPL", []));
      },
    };
    await fetchChart(network, { assetClass: "stock", identifier: "AAPL" }, "mentions", 7);
    expect(seen?.auth).toEqual({ type: "bearer", secretKey: SECRET_KEY });
    expect(JSON.stringify(seen?.headers)).not.toMatch(/authorization|token|key/i);
    expect(seen?.url).not.toMatch(/key|token/i);
    expect(seen?.method).toBe("GET");
  });

  it("turns a thrown error into a result", async () => {
    const down: NetworkLike = { request: async () => { throw new Error("dns failure"); } };
    expect(await fetchChart(down, { assetClass: "stock", identifier: "AAPL" }, "mentions", 7)).toMatchObject({ ok: false, kind: "network" });
    const noKey: NetworkLike = { request: async () => { throw new Error("secret assetfeed-api-key not found"); } };
    const refused: NetworkLike = { request: async () => { throw new Error("Check your input and try again."); } };
    expect(await fetchChart(refused, { assetClass: "stock", identifier: "AAPL" }, "mentions", 7)).toMatchObject({ ok: false, kind: "refused" });
    expect(await fetchChart(noKey, { assetClass: "stock", identifier: "AAPL" }, "mentions", 7)).toMatchObject({ ok: false, kind: "no_key" });
  });
});
