// The Halo Age screen's pure sums: the age scale's span around two ages, and the week-on-week change's reading from
// the weekly history.
import { describe, expect, it } from "vitest";
import { ageSpan, categorySpans, bodyMapContext, monitorTitles, stressCardLabel, stressChartEmpty, stressEmpty, stressVsLine, weekBefore, weeklyText } from "./format";

describe("ageSpan", () => {
  it("spans whole fives with a few years of air around both ages", () => {
    expect(ageSpan(36.8, 34.0)).toEqual([30, 45]);
    expect(ageSpan(34.0, 36.8)).toEqual([30, 45]);
  });

  it("is at least ten years wide", () => {
    expect(ageSpan(30, 30)).toEqual([25, 35]);
    const [lo, hi] = ageSpan(41, 41.2);
    expect(hi - lo).toBeGreaterThanOrEqual(10);
  });

  it("keeps both ages well inside it", () => {
    for (const [a, b] of [
      [22, 29.5],
      [61.3, 55],
      [45, 45.1],
    ]) {
      const [lo, hi] = ageSpan(a, b);
      expect(Math.min(a, b) - lo).toBeGreaterThanOrEqual(4);
      expect(hi - Math.max(a, b)).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("weekBefore", () => {
  const history = [
    { day: "2026-09-27", value: 35.4 },
    { day: "2026-10-04", value: 35.1 },
    { day: "2026-10-11", value: 34.9 },
  ];

  it("reads the week before the shown one", () => {
    expect(weekBefore(history, "2026-10-11")).toBe(35.1);
  });

  it("skips a week without a value but never reaches back past 7 days", () => {
    const gap = [...history.slice(0, 2), { day: "2026-10-11", value: null }];
    expect(weekBefore(gap, "2026-10-18")).toBeNull();
    expect(weekBefore(gap, "2026-10-11")).toBe(35.1);
  });

  it("is null without an earlier reading", () => {
    expect(weekBefore([], "2026-10-11")).toBeNull();
    expect(weekBefore(history.slice(0, 1), "2026-09-27")).toBeNull();
  });
});

describe("past-day copy on Stress and Health Monitor", () => {
  it("keeps today's words on today", () => {
    expect(stressEmpty(true)).toBe("No still minutes to score yet today.");
    expect(stressChartEmpty(true)).toBe("No still minutes to score yet today. Stress is measured only while you are not moving.");
    expect(monitorTitles("2026-11-30", true)).toEqual({ vitals: "Last night’s vitals", readings: "Last night’s readings" });
  });

  it("drops 'today' and names the night by date on a past day", () => {
    expect(stressEmpty(false)).toBe("No still minutes scored on this day.");
    expect(stressChartEmpty(false)).toBe("No still minutes scored on this day. Stress is measured only while you are not moving.");
    expect(monitorTitles("2026-11-30", false)).toEqual({ vitals: "Vitals, Nov 29–30", readings: "Readings, Nov 29–30" });
    expect(monitorTitles("2026-12-01", false).vitals).toBe("Vitals, Nov 30 – Dec 1");
  });

  it("the Body map card names that night on a past day", () => {
    expect(bodyMapContext(true)).toContain("last night’s vitals");
    expect(bodyMapContext(false)).toContain("that night’s vitals");
  });
});

describe("weeklyText", () => {
  it("writes the week, its target and the sentence in one form", () => {
    const t = weeklyText(135, 150, "Nov 30", "Dec 3");
    expect(t.value).toBe("2 h 15 min");
    expect(t.target).toBe("of 2 h 30 min");
    expect(t.sentence).toBe("Nov 30 – Dec 3, toward the 2 h 30 min a week the WHO recommends");
    expect(weeklyText(45, 150, "Nov 30", "Dec 3").value).toBe("45 min");
  });
});

describe("stressCardLabel", () => {
  const plain = (s: string) => s.replace(/\u00a0/g, " ");
  it("speaks the time in words, never h:mm hours", () => {
    expect(plain(stressCardLabel(45, null))).toBe("Stress: 45 minutes of high stress today");
    expect(plain(stressCardLabel(72, "More than a typical Monday"))).toBe("Stress: 1 hour 12 minutes of high stress today. More than a typical Monday");
  });
});

describe("stressVsLine", () => {
  it("says about the same on an even day, not under", () => {
    expect(stressVsLine(0, 0, "Monday")).toEqual({ text: "About the same as a typical Monday so far", dir: "flat" });
    expect(stressVsLine(31, 30, "Monday")?.dir).toBe("flat");
  });
  it("says more or so-far-under past a minute either way", () => {
    expect(stressVsLine(40, 30, "Monday")).toEqual({ text: "More than a typical Monday", dir: "up" });
    expect(stressVsLine(10, 30, "Monday")).toEqual({ text: "So far, under a typical Monday", dir: "down" });
  });
  it("has no line without a typical day", () => {
    expect(stressVsLine(10, null, "Monday")).toBeNull();
  });
});

describe("categorySpans", () => {
  const spans = categorySpans({ fair: 40, good: 60, excellent: 80, superior: 95 });

  it("centres each word over the span it names", () => {
    expect(spans.map((s) => [s.word, s.centre])).toEqual([
      ["Poor", 20],
      ["Fair", 50],
      ["Good", 70],
      ["Excellent", 87.5],
      ["Superior", 90],
    ]);
  });

  it("puts neighbours on alternate rows", () => {
    expect(spans.map((s) => s.row)).toEqual([0, 1, 0, 1, 0]);
  });

  it("keeps the 70th percentile's marker over Good", () => {
    const at70 = spans.reduce((a, b) => (Math.abs(b.centre - 70) < Math.abs(a.centre - 70) ? b : a));
    expect(at70.word).toBe("Good");
  });
});
