import { describe, expect, it } from "vitest";
import { durationWords, signedDurationWords } from "./format";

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
