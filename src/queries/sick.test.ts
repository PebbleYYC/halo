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

describe("named symptoms", () => {
  it("names only what was logged in the last three days of the illness", () => {
    const e = [sym("2026-11-15", "FEVER"), sym("2026-11-17", "COUGH"), sym("2026-11-19", "COUGH"), sym("2026-11-21", "COUGH"), sym("2026-11-29", "CONGESTION")];
    const s = sickSpellFrom([...e, sym("2026-11-23", "COUGH"), sym("2026-11-25", "COUGH"), sym("2026-11-27", "COUGH")], [], "2026-11-30", null);
    expect(s?.since).toBe("2026-11-15");
    expect(s?.symptoms).toEqual(["cough", "congestion"]);
  });
});

describe("logs behind it", () => {
  it("lists each illness log in the spell, newest first, with everything it said", () => {
    const s = sickSpellFrom([{ ...sym("2026-11-28", "COUGH", "HEADACHE"), ts: 100 }, { ...sym("2026-11-29", "CONGESTION"), ts: 200 }], [], "2026-11-30", null);
    expect(s?.logs).toEqual([
      { day: "2026-11-29", ts: 200, symptoms: ["Congestion"] },
      { day: "2026-11-28", ts: 100, symptoms: ["Cough", "Headache"] },
    ]);
  });
});
