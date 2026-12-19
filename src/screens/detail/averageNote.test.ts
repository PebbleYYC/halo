// The Workout details card says its numbers are against the 30-day average only when one is (#252).
import { describe, expect, it } from "vitest";
import { comparesToAverage } from "./averageNote";

const stat = (value: number | null, average: number | null) => ({ metric: { value } as never, average });

describe("comparesToAverage", () => {
  it("is false for a first workout of its kind: no averages", () => {
    expect(comparesToAverage([stat(42, null), stat(130, null)])).toBe(false);
  });
  it("is false when the only average has no value to compare", () => {
    expect(comparesToAverage([stat(null, 120)])).toBe(false);
  });
  it("is true when one stat compares", () => {
    expect(comparesToAverage([stat(42, null), stat(130, 125)])).toBe(true);
  });
  it("is false with no stats", () => {
    expect(comparesToAverage([])).toBe(false);
  });
});
