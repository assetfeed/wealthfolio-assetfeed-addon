import type { MentionStats, SeriesPoint } from "./types";

/** "Discussed more than usual" needs at least this many posts on the last day... */
export const MIN_POSTS_FOR_FLAG = 20;
/** ...and at least this many times the usual daily number. */
export const FLAG_FACTOR = 2;

function numericPoints(series: SeriesPoint[]): { date: string; value: number }[] {
  return series
    .filter((p): p is { date: string; value: number } => typeof p.value === "number" && Number.isFinite(p.value))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Posts on the last day of the series against the mean of the days before it.
 * The last day is whatever AssetFeed returned last: it is shown with its real date,
 * never as "today" or "yesterday".
 */
export function computeMentionStats(series: SeriesPoint[]): MentionStats | null {
  const points = numericPoints(series);
  if (points.length === 0) return null;

  const last = points[points.length - 1];
  const earlier = points.slice(0, -1);
  const baselineAvg = earlier.length > 0 ? earlier.reduce((sum, p) => sum + p.value, 0) / earlier.length : null;
  const ratio = baselineAvg !== null && baselineAvg > 0 ? last.value / baselineAvg : null;
  const elevated = baselineAvg !== null && last.value >= MIN_POSTS_FOR_FLAG && last.value >= FLAG_FACTOR * baselineAvg;

  return {
    lastDate: last.date,
    lastValue: last.value,
    baselineAvg,
    baselineDays: earlier.length,
    baselineFrom: earlier.length > 0 ? earlier[0].date : null,
    baselineTo: earlier.length > 0 ? earlier[earlier.length - 1].date : null,
    ratio,
    elevated,
  };
}

/** The newest sentiment value that is not null (a null day had too few posts). */
export function latestIndexPoint(series: SeriesPoint[]): { date: string; value: number } | null {
  const points = numericPoints(series);
  return points.length > 0 ? points[points.length - 1] : null;
}
