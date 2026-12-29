import { describe, expect, it } from "vitest";
import { ago, agoShort, asSentence, clock, durationShort, durationWords, formatValue, signedDurationWords, stampLabel, windowLabel } from "./format";

const plain = (s: string) => s.replace(/ /g, " ");

describe("short durations", () => {
  it("writes h and min, never hr", () => {
    expect(plain(durationShort(72))).toBe("1 h 12 min");
    expect(plain(durationShort(120))).toBe("2 h");
    expect(plain(durationShort(45))).toBe("45 min");
  });

  it("writes a period's total in words, not as a clock time (Activities summary)", () => {
    expect(plain(durationShort(754.4))).toBe("12 h 34 min");
    expect(plain(durationWords(754.4))).toBe("12 hours 34 minutes");
  });
});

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

describe("stampLabel", () => {
  const tz = "America/Regina"; // UTC−6, no DST
  const now = Date.parse("2026-12-07T15:00:00Z"); // Mon Dec 7, 09:00
  it("reads today's time as a clock time only", () => {
    expect(stampLabel(Date.parse("2026-12-07T13:30:00Z"), now, tz)).toBe("07:30");
  });
  it("leads an earlier time with its day, in the user's zone", () => {
    expect(stampLabel(Date.parse("2026-12-07T04:30:00Z"), now, tz)).toBe("Yesterday · 22:30");
    expect(stampLabel(Date.parse("2026-12-05T04:30:00Z"), now, tz)).toBe("Fri, Dec 4 · 22:30");
  });
});

describe("Coach evidence times", () => {
  it("writes a bedtime as 24-hour, as on Sleep", () => {
    expect(clock(Date.parse("2026-12-03T04:30:00Z"), "America/Regina")).toBe("22:30");
  });
  it("lines a row's duration up as h:mm", () => {
    expect(formatValue("duration", 412)).toBe("6:52");
    expect(formatValue("duration", 38)).toBe("0:38");
  });
});

describe("asSentence", () => {
  it("adds a full stop, but not after an ellipsis or one already there", () => {
    expect(asSentence("Synced 5 minutes ago")).toBe("Synced 5 minutes ago.");
    expect(asSentence("Syncing…")).toBe("Syncing…");
    expect(asSentence("Done.")).toBe("Done.");
  });
});

describe("sync age", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const before = (min: number) => now - min * 60000;
  it("floors like the bar, so the words and the bar give one age", () => {
    expect(plain(ago(before(59), now))).toBe("59 minutes ago");
    expect(agoShort(before(59), now)).toBe("59m");
    expect(plain(ago(before(90), now))).toBe("1 hour ago");
    expect(agoShort(before(90), now)).toBe("1h");
    expect(plain(ago(before(47 * 60), now))).toBe("47 hours ago");
    expect(agoShort(before(47 * 60), now)).toBe("47h");
    expect(plain(ago(before(71 * 60), now))).toBe("2 days ago");
    expect(agoShort(before(71 * 60), now)).toBe("2d");
  });
});
