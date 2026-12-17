import { lookupIdentifier } from "./coins";
import { formatDay } from "./dates";
import type { ParsedChart, SeriesPoint, TickerRef } from "./types";

export const API_URL = "https://api.assetfeed.com/api/v2/get_chart_data";
/** Name of the secret that holds the user's key. The key itself is never read back by this add-on. */
export const SECRET_KEY = "assetfeed-api-key";
/** Longest history asked for the post counts. Plans with a shorter limit get the limit instead. */
export const DEFAULT_DAYS = 7;
/** Shortest window AssetFeed serves, so every plan can read it. Used for the sentiment index. */
export const MIN_DAYS = 3;

export type ChartKind = "mentions" | "index";

/** The slice of `ctx.api.network` this module needs. */
export interface NetworkLike {
  request(request: {
    url: string;
    method?: "GET";
    headers?: Record<string, string>;
    auth?: { type: "bearer"; secretKey: string };
    timeoutSecs?: number;
  }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
}

export type FetchFailureKind =
  | "unauthorized" // 401: key missing or wrong
  | "forbidden" // 403: key not allowed to do this
  | "tier_restricted" // 403: the plan covers fewer days than asked
  | "rate_limited" // 429
  | "allowance_used" // 429 with credits_exhausted / insufficient_credits: the monthly allowance of the key is gone
  | "no_data" // 422: AssetFeed has nothing for this ticker
  | "no_key" // the key is not stored on this device
  | "refused" // Wealthfolio refused the request before it left: host not approved or key missing
  | "server" // 5xx or an unexpected status
  | "network" // request failed before an answer
  | "bad_response"; // answer is not what the API documents

export type FetchResult =
  | { ok: true; chart: ParsedChart }
  | { ok: false; kind: FetchFailureKind; status?: number; message: string; retryAfterSecs?: number; limitDays?: number };

/** Failures after which every further ticker would fail the same way, so the update stops. */
export function isFatal(kind: FetchFailureKind): boolean {
  return kind === "unauthorized" || kind === "forbidden" || kind === "rate_limited" || kind === "allowance_used" || kind === "no_key" || kind === "refused";
}

export function buildUrl(ref: TickerRef, kind: ChartKind, days: number): string {
  const params = new URLSearchParams({
    class: ref.assetClass,
    identifier: lookupIdentifier(ref),
    kind,
    days: String(days),
  });
  return `${API_URL}?${params.toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks the documented shape `{data:{asset:{identifier,name},series:[{date,value}]}}`. Returns null for anything else. */
export function parseChartResponse(body: string): ParsedChart | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(json) || !isRecord(json.data)) return null;
  const { asset, series } = json.data;
  if (!isRecord(asset) || typeof asset.identifier !== "string" || !Array.isArray(series)) return null;

  const points: SeriesPoint[] = [];
  for (const row of series) {
    if (!isRecord(row) || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(row.date)) return null;
    const value = row.value;
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) return null;
    points.push({ date: row.date.slice(0, 10), value });
  }
  return { identifier: asset.identifier, name: typeof asset.name === "string" ? asset.name : null, series: points };
}

/**
 * True when the identifier in the answer is not the one asked for. Pass what was asked
 * (`lookupIdentifier`), not the ticker: for a coin the answer carries the slug.
 */
export function isDifferentAsset(requested: string, returned: string): boolean {
  return requested.trim().toUpperCase() !== returned.trim().toUpperCase();
}

function errorFields(body: string): { code: string | null; message: string | null; resetsAt: string | null } {
  try {
    const json: unknown = JSON.parse(body);
    if (isRecord(json) && isRecord(json.error)) {
      const resets = json.error.resets_at ?? json.resets_at;
      return {
        code: typeof json.error.code === "string" ? json.error.code : null,
        message: typeof json.error.message === "string" ? json.error.message : null,
        resetsAt: typeof resets === "string" ? resets : null,
      };
    }
  } catch {
    // not JSON: fall through
  }
  return { code: null, message: null, resetsAt: null };
}

/** Error codes of a 429 that mean the monthly allowance of the key is used up, not a short-lived limit. */
const ALLOWANCE_CODES = new Set(["credits_exhausted", "insufficient_credits"]);

/** `The monthly request allowance for this key is used up. It resets on 1 Jan 2027.` (no date when the answer has none) */
export function allowanceMessage(resetsAt: string | null): string {
  const base = "The monthly request allowance for this key is used up.";
  return resetsAt && /^\d{4}-\d{2}-\d{2}/.test(resetsAt) ? `${base} It resets on ${formatDay(resetsAt)}.` : base;
}

function header(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

/** `Your Free plan includes up to 3 days of history; ...` -> 3 */
export function parsePlanLimitDays(message: string | null): number | undefined {
  const match = message ? /up to (\d+) days/i.exec(message) : null;
  const days = match ? Number(match[1]) : NaN;
  return Number.isInteger(days) && days > 0 ? days : undefined;
}

export function interpretResponse(
  response: { status: number; headers: Record<string, string>; body: string },
): FetchResult {
  const { status } = response;
  if (status === 200) {
    const chart = parseChartResponse(response.body);
    return chart
      ? { ok: true, chart }
      : { ok: false, kind: "bad_response", status, message: "AssetFeed sent an answer this add-on does not understand." };
  }

  const { code, message, resetsAt } = errorFields(response.body);

  if (status === 401) {
    return { ok: false, kind: "unauthorized", status, message: "AssetFeed did not accept the API key (401). Check that it is copied in full and has not been revoked." };
  }
  if (status === 403) {
    if (code === "tier_restricted") {
      return { ok: false, kind: "tier_restricted", status, message: message ?? "Your plan does not include this much history.", limitDays: parsePlanLimitDays(message) };
    }
    return { ok: false, kind: "forbidden", status, message: `AssetFeed refused this key (403)${message ? `: ${message}` : "."}` };
  }
  if (status === 429) {
    if (code !== null && ALLOWANCE_CODES.has(code)) {
      return { ok: false, kind: "allowance_used", status, message: allowanceMessage(resetsAt) };
    }
    const retry = Number(header(response.headers, "retry-after"));
    const retryAfterSecs = Number.isFinite(retry) && retry > 0 ? retry : undefined;
    return { ok: false, kind: "rate_limited", status, retryAfterSecs, message: "The AssetFeed request limit for this key is reached (429)." };
  }
  if (status === 422) {
    return { ok: false, kind: "no_data", status, message: message ?? "AssetFeed has no data for this ticker." };
  }
  return { ok: false, kind: "server", status, message: `AssetFeed answered with an unexpected status (${status}).` };
}

/** One request. Never throws: every failure comes back as a typed result. */
export async function fetchChart(network: NetworkLike, ref: TickerRef, kind: ChartKind, days: number): Promise<FetchResult> {
  try {
    const response = await network.request({
      url: buildUrl(ref, kind, days),
      method: "GET",
      headers: { Accept: "application/json" },
      auth: { type: "bearer", secretKey: SECRET_KEY },
      timeoutSecs: 15,
    });
    return interpretResponse(response);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (/secret/i.test(text) && /(not found|missing|no such|not set|unavailable)/i.test(text)) {
      return { ok: false, kind: "no_key", message: "No API key is stored. Add your AssetFeed key first." };
    }
    // The host words its refusals vaguely ("Check your input and try again"): they mean the request never left
    // because api.assetfeed.com is not approved for this add-on, or no key is stored.
    if (/check your input|not approved|not allowed|invalid.?input|permission/i.test(text)) {
      return {
        ok: false,
        kind: "refused",
        message:
          "Wealthfolio refused to send the request. Check that api.assetfeed.com is ticked under Network hosts for this add-on (Settings, Add-ons) and that your API key is saved.",
      };
    }
    return { ok: false, kind: "network", message: "Could not reach AssetFeed. Check your connection and try again." };
  }
}
