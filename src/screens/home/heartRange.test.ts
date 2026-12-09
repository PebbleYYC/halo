// The Heart Rate card's numbers: the range capsules' stretches and the reading's age.
import { describe, expect, it } from "vitest";
import { rangeSlots, rangeText, readingAge } from "./heartRange";

describe("rangeSlots", () => {
  const end = 1_800_000_000;
  it("gathers 30 minutes into equal stretches, each its low and high, oldest first", () => {
    const samples = [
      { ts: end - 29 * 60, bpm: 60 },
      { ts: end - 28 * 60, bpm: 72 },
      { ts: end - 2 * 60, bpm: 90 },
      { ts: end, bpm: 84 },
    ];
    const r = rangeSlots(samples, end, 6, 30);
    expect(r).toHaveLength(6);
    expect(r[0]).toEqual({ min: 60, max: 72 });
    expect(r.slice(1, 5)).toEqual([null, null, null, null]);
    expect(r[5]).toEqual({ min: 84, max: 90 });
  });

  it("leaves out readings before the window, after the newest, and without a rate", () => {
    const samples = [
      { ts: end - 31 * 60, bpm: 50 },
      { ts: end - 10 * 60, bpm: 0 },
      { ts: end + 60, bpm: 120 },
    ];
    expect(rangeSlots(samples, end, 3, 30)).toEqual([null, null, null]);
  });

  it("returns nothing to draw for no stretches", () => {
    expect(rangeSlots([{ ts: end, bpm: 70 }], end, 0, 30)).toEqual([]);
  });
});

describe("readingAge", () => {
  it("says how long ago a reading under an hour old was taken", () => {
    const now = 1_800_000_000_000;
    expect(readingAge(now / 1000 - 120, now, "UTC")).toMatch(/^2\sminutes ago$/);
  });

  it("gives the clock time for an older reading the same day", () => {
    // 15:00 UTC, read at 18:00 UTC.
    const ts = Date.UTC(2026, 9, 17, 15, 0) / 1000;
    expect(readingAge(ts, Date.UTC(2026, 9, 17, 18, 0), "UTC")).toBe("Updated 15:00");
  });
});

describe("rangeText", () => {
  // The newest reading at 14:32 UTC.
  const ts = Date.UTC(2026, 9, 17, 14, 32) / 1000;

  it("calls a fresh range the last 30 minutes", () => {
    expect(rangeText(62, 75, ts, ts * 1000 + 5 * 60_000, 30, "UTC")).toEqual({
      line: "62–75 last 30 min",
      spoken: "62 to 75 over the last 30 minutes",
    });
  });

  it("says when an old reading's range ends", () => {
    expect(rangeText(62, 75, ts, ts * 1000 + 3 * 60 * 60_000, 30, "UTC")).toEqual({
      line: "62–75 in the 30 min to 14:32",
      spoken: "62 to 75 in the 30 minutes to 14:32",
    });
  });

  it("shows one value once, not as a range", () => {
    expect(rangeText(72, 72, ts, ts * 1000, 30, "UTC").line).toBe("72 last 30 min");
    expect(rangeText(72, 72, ts, ts * 1000 + 60 * 60_000, 30, "UTC")).toEqual({
      line: "72 in the 30 min to 14:32",
      spoken: "72 in the 30 minutes to 14:32",
    });
  });
});
