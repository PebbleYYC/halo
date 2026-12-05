import { describe, expect, it } from "vitest";
import { wakeDay } from "./wakeDay";

const TZ = "America/Regina";
// Regina is UTC-6 all year.
const at = (day: string, hhmm: string) => Date.parse(`${day}T${hhmm}:00-06:00`) / 1000;

describe("wakeDay", () => {
  it("keeps yesterday after midnight until the night's sleep is in", () => {
    expect(wakeDay(at("2026-12-04", "01:30"), TZ, "2026-12-03")).toBe("2026-12-03");
  });
  it("moves to the clock's day once a main sleep ends on it", () => {
    expect(wakeDay(at("2026-12-04", "07:10"), TZ, "2026-12-04")).toBe("2026-12-04");
  });
  it("moves at 05:00 even with no sleep recorded", () => {
    expect(wakeDay(at("2026-12-04", "04:59"), TZ, "2026-12-03")).toBe("2026-12-03");
    expect(wakeDay(at("2026-12-04", "05:00"), TZ, "2026-12-03")).toBe("2026-12-04");
  });
  it("is the clock's day for someone with no sleep at all", () => {
    expect(wakeDay(at("2026-12-04", "01:30"), TZ, null)).toBe("2026-12-04");
  });
});
