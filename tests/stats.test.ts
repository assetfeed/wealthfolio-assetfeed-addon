import { describe, expect, it } from "vitest";
import { computeMentionStats, latestIndexPoint } from "../src/lib/stats";
import { formatDay, formatDayRange } from "../src/lib/dates";

const pts = (...values: (number | null)[]) =>
  values.map((value, i) => ({ date: `2026-12-${String(10 + i).padStart(2, "0")}`, value }));

describe("computeMentionStats", () => {
  it("compares the last day with the mean of the days before it", () => {
    const s = computeMentionStats(pts(10, 20, 30, 40, 50, 60, 70))!;
    expect(s.lastDate).toBe("2026-12-16");
    expect(s.lastValue).toBe(70);
    expect(s.baselineAvg).toBe(35);
    expect(s.baselineDays).toBe(6);
    expect(s.baselineFrom).toBe("2026-12-10");
    expect(s.baselineTo).toBe("2026-12-15");
    expect(s.ratio).toBe(2);
  });

  it("flags exactly twice the usual with at least 20 posts", () => {
    expect(computeMentionStats(pts(10, 10, 10, 20))!.elevated).toBe(true);
  });

  it("does not flag below 2x", () => {
    expect(computeMentionStats(pts(10, 10, 10, 19.9))!.elevated).toBe(false);
  });

  it("does not flag a spike under 20 posts, however large the ratio", () => {
    expect(computeMentionStats(pts(1, 1, 1, 19))!.elevated).toBe(false);
  });

  it("flags 20 posts against a quiet average of zero", () => {
    const s = computeMentionStats(pts(0, 0, 0, 20))!;
    expect(s.elevated).toBe(true);
    expect(s.ratio).toBeNull();
  });

  it("does not flag when there is nothing to compare with", () => {
    const s = computeMentionStats(pts(500))!;
    expect(s.baselineAvg).toBeNull();
    expect(s.baselineDays).toBe(0);
    expect(s.elevated).toBe(false);
  });

  it("sorts by date and ignores null days", () => {
    const s = computeMentionStats([
      { date: "2026-12-12", value: 40 },
      { date: "2026-12-10", value: 10 },
      { date: "2026-12-11", value: null },
    ])!;
    expect(s.lastDate).toBe("2026-12-12");
    expect(s.baselineAvg).toBe(10);
    expect(s.baselineDays).toBe(1);
  });

  it("returns null for an empty series", () => {
    expect(computeMentionStats([])).toBeNull();
    expect(computeMentionStats(pts(null, null))).toBeNull();
  });

  it("counts a zero day in the average", () => {
    expect(computeMentionStats(pts(0, 30, 20))!.baselineAvg).toBe(15);
  });
});

describe("latestIndexPoint", () => {
  it("takes the newest day that has a value", () => {
    expect(latestIndexPoint(pts(40, 55, null))).toEqual({ date: "2026-12-11", value: 55 });
  });
  it("is null when every day is empty", () => {
    expect(latestIndexPoint(pts(null, null))).toBeNull();
  });
});

describe("dates", () => {
  it("writes the real date", () => {
    expect(formatDay("2026-12-05")).toBe("5 Dec 2026");
    expect(formatDay("nonsense")).toBe("nonsense");
  });
  it("writes ranges", () => {
    expect(formatDayRange("2026-12-10", "2026-12-12")).toBe("10 Dec - 12 Dec 2026");
    expect(formatDayRange("2025-12-30", "2026-01-02")).toBe("30 Dec 2025 - 2 Jan 2026");
    expect(formatDayRange("2026-12-10", "2026-12-10")).toBe("10 Dec 2026");
  });
});
