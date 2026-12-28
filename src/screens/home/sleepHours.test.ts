// The Today hero's night: no zero parts, written or spoken.
import { describe, expect, it } from "vitest";
import { hoursParts, hoursSpoken, hoursText, needStatus } from "./sleepHours";

const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("hoursText", () => {
  it("drops a zero part", () => {
    expect(hoursText(420)).toBe("7 h");
    expect(hoursText(45)).toBe("45 min");
    expect(hoursText(388)).toBe("6 h 28 min");
    expect(hoursText(null)).toBeNull();
  });
});

describe("hoursSpoken", () => {
  it("drops a zero part", () => {
    expect(plain(hoursSpoken(420))).toBe("7 hours");
    expect(plain(hoursSpoken(45))).toBe("45 minutes");
    expect(plain(hoursSpoken(388))).toBe("6 hours 28 minutes");
    expect(hoursSpoken(null)).toBe("no sleep recorded");
  });
});

describe("needStatus", () => {
  it("meets the need only at or above it", () => {
    expect(needStatus(480, 480)).toBe("met");
    expect(needStatus(500, 480)).toBe("met");
    expect(needStatus(455, 480)).toBe("close");
    expect(needStatus(450, 480)).toBe("close");
    expect(needStatus(449, 480)).toBe("short");
    expect(needStatus(null, 480)).toBe("none");
  });
});

describe("hoursParts", () => {
  it("drops a zero part", () => {
    expect(hoursParts(420)).toEqual([{ n: 7, unit: "h" }]);
    expect(hoursParts(45)).toEqual([{ n: 45, unit: "min" }]);
    expect(hoursParts(388)).toEqual([{ n: 6, unit: "h" }, { n: 28, unit: "min" }]);
    expect(hoursParts(0)).toEqual([{ n: 0, unit: "min" }]);
    expect(hoursParts(null)).toBeNull();
  });
});
