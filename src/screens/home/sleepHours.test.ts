// The Today hero's night: no zero parts, written or spoken.
import { describe, expect, it } from "vitest";
import { hoursSpoken, hoursText } from "./sleepHours";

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
