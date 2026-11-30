import { describe, expect, it, vi } from "vitest";
import { sickSpellFrom, symptomList } from "./sick";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn() } }));

const sym = (day: string, ...symptoms: string[]) => ({ type: "symptoms", day, data: { symptoms } });

describe("sickSpellFrom", () => {
  it("is unwell from the first illness log while logs keep coming, and names the symptoms", () => {
    const e = [sym("2026-11-26", "COUGH"), sym("2026-11-28", "COUGH", "CONGESTION"), sym("2026-11-29", "SORE_THROAT", "COUGH")];
    const s = sickSpellFrom(e, [], "2026-11-30", null);
    expect(s).toMatchObject({ since: "2026-11-26", last: "2026-11-29" });
    expect(symptomList(s!)).toBe("cough, congestion and sore throat");
  });
  it("ends three days after the last log, or when they say they're better", () => {
    const e = [sym("2026-11-26", "FEVER")];
    expect(sickSpellFrom(e, [], "2026-11-28", null)).not.toBeNull();
    expect(sickSpellFrom(e, [], "2026-11-29", null)).toBeNull();
    expect(sickSpellFrom(e, [], "2026-11-27", "2026-11-27")).toBeNull();
  });
  it("counts the check-in's Illness answer, not allergies or a headache alone", () => {
    expect(sickSpellFrom([sym("2026-11-30", "ALLERGIES", "HEADACHE")], [], "2026-11-30", null)).toBeNull();
    expect(sickSpellFrom([], [{ day: "2026-11-30", tag: "illness", value: 1 }], "2026-11-30", null)).toMatchObject({ since: "2026-11-30", symptoms: [] });
  });
});
