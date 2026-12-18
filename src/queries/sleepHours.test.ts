import { describe, expect, it } from "vitest";
import type { DayRow } from "./common";
import { hoursOf } from "./sleep";

const T = "2026-12-17";
const START = 1_766_034_060; // bed, unix seconds
const END = START + 7 * 3600 + 19 * 60;
const night = (staged: boolean) => new Map<string, DayRow>([[T, { sleep: { main: { start: START, end: END, asleepMin: 410, staged } } } as unknown as DayRow]]);

describe("hoursOf", () => {
  it("keeps an unstaged night's bed and wake times", () => {
    expect(hoursOf(night(false), T, null, true).value).toMatchObject({ asleepMin: 410, bed: START * 1000, wake: END * 1000 });
  });
  it("gives a staged night the same times", () => {
    expect(hoursOf(night(true), T, null, true).value).toMatchObject({ bed: START * 1000, wake: END * 1000 });
  });
  it("has no times without a night", () => {
    expect(hoursOf(new Map(), T, "no_data", false).value ?? null).toBeNull();
  });
});
