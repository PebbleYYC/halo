import { describe, expect, it } from "vitest";
import { durationWords, signedDurationWords, windowLabel } from "./format";

const plain = (s: string) => s.replace(/ /g, " ");

describe("spoken durations", () => {
  it("says hours and minutes in words, not as a clock time", () => {
    expect(plain(durationWords(192))).toBe("3 hours 12 minutes");
    expect(plain(durationWords(60))).toBe("1 hour");
    expect(plain(durationWords(24))).toBe("24 minutes");
  });

  it("puts the sign in words", () => {
    expect(plain(signedDurationWords(24, "plus"))).toBe("plus 24 minutes");
    expect(plain(signedDurationWords(-75, "minus"))).toBe("minus 1 hour 15 minutes");
    expect(plain(signedDurationWords(0, "plus"))).toBe("plus 0 minutes");
  });
});

describe("windowLabel", () => {
  const tz = "America/Regina"; // UTC−6, no DST
  const at = (iso: string) => Date.parse(iso);
  it("reads today's window as clock times only", () => {
    expect(windowLabel(at("2026-12-02T13:12:00Z"), at("2026-12-02T13:40:00Z"), "2026-12-02", tz)).toBe("07:12 – 07:40");
  });
  it("leads an earlier window with its day, in the user's zone", () => {
    expect(windowLabel(at("2026-12-02T03:12:00Z"), at("2026-12-02T03:40:00Z"), "2026-12-02", tz)).toBe("Yesterday · 21:12 – 21:40");
    expect(windowLabel(at("2026-11-30T13:12:00Z"), at("2026-11-30T13:40:00Z"), "2026-12-02", tz)).toBe("Mon, Nov 30 · 07:12 – 07:40");
  });
});
