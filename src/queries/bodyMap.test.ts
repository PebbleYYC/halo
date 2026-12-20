import { describe, expect, it } from "vitest";
import { bmiOf, sleepRow, symptomMarks, vitalRow } from "./bodyMap";
import { parseBodyMap } from "@/state/bodyMap";

const ok = (value: number) => ({ value, reason: null, provisional: false });
const none = { value: null, reason: "no_data" as const, provisional: false };

describe("symptomMarks", () => {
  const tz = "America/Regina";
  const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  it("places a headache on the head with its severity, and back pain on the lower back", () => {
    const marks = symptomMarks(
      [
        { id: "a", type: "symptoms", ts: at("2026-12-18T15:10:00Z"), day: "2026-12-18", data: { symptoms: ["HEADACHE", "FATIGUE"], headache: "SEVERE" } },
        { id: "b", type: "symptoms", ts: at("2026-12-17T20:00:00Z"), day: "2026-12-17", data: { symptoms: ["BACK_PAIN"] } },
        { id: "c", type: "weight", ts: at("2026-12-18T12:00:00Z"), day: "2026-12-18", data: { kg: 80 } },
      ],
      "2026-12-18",
      tz,
    );
    expect(marks.map((m) => [m.id, m.region, m.sev, !!m.head])).toEqual([
      ["a:HEADACHE", "Headache", 3, true],
      ["b:BACK_PAIN", "Lower back", 2, false],
    ]);
    expect(marks[0].p).toBeUndefined();
    expect(marks[1].p).toEqual([0, 1.04, -0.105]);
    expect(marks[0].from).toMatch(/^Journal, today, /);
    expect(marks[1].from).toMatch(/^Journal, yesterday, /);
  });
  it("leaves symptoms with no place off the figure", () => {
    expect(symptomMarks([{ id: "x", type: "symptoms", ts: 0, day: "2026-12-18", data: { symptoms: ["FEVER", "FATIGUE"] } }], "2026-12-18", "UTC")).toEqual([]);
  });
});

describe("vitalRow", () => {
  it("shows the reading with its unit and your range", () => {
    expect(vitalRow({ key: "restingHr", unit: "bpm", metric: ok(57), range: { low: 52, high: 60 }, status: "in_range", chip: { tone: "optimal", text: "Within 52.0 - 60.0" } })).toEqual({ k: "Resting heart rate", v: "57 bpm", usual: "Your range 52.0–60.0" });
  });
  it("flags only a reading out on the side that matters", () => {
    expect(vitalRow({ key: "hrv", unit: "ms", metric: ok(30), range: { low: 40, high: 70 }, status: "low", chip: { tone: "warning", text: "Low, below 40.0" } }).off).toBe("Low, below 40.0");
    expect(vitalRow({ key: "hrv", unit: "ms", metric: ok(90), range: { low: 40, high: 70 }, status: "high", chip: { tone: "neutral", text: "Above 70.0, nothing to flag" } }).off).toBeUndefined();
  });
  it("says when there's no reading", () => {
    expect(vitalRow({ key: "resp", unit: "rpm", metric: none, range: null, status: "no_data", chip: null })).toEqual({ k: "Breathing rate", v: null, usual: "No reading last night" });
  });
});

describe("bmiOf and sleepRow", () => {
  it("works out BMI to one decimal, and none without both numbers", () => {
    expect(bmiOf(80, 180)).toBe(24.7);
    expect(bmiOf(80, null)).toBeNull();
    expect(bmiOf(null, 180)).toBeNull();
  });
  it("flags a night an hour or more short of its need", () => {
    expect(sleepRow(372, 460).off).toBe("Short");
    expect(sleepRow(420, 460).off).toBeUndefined();
    expect(sleepRow(null, 460).v).toBeNull();
  });
});

describe("parseBodyMap", () => {
  it("keeps valid marks and drops broken ones", () => {
    const s = parseBodyMap(JSON.stringify({ mine: [{ id: "1", region: "Left knee", p: [0.08, 0.45, 0.03], sev: 2, from: "You" }, { id: "2", region: "x", p: [1], sev: 2 }], hidden: ["a", 3], where: { a: "Forehead", b: 4 } }));
    expect(s.mine.map((m) => m.id)).toEqual(["1"]);
    expect(s.hidden).toEqual(["a"]);
    expect(s.where).toEqual({ a: "Forehead" });
  });
  it("starts empty from nothing or junk", () => {
    expect(parseBodyMap(null)).toEqual({ mine: [], hidden: [], where: {} });
    const look = { sx: "female", photo: "data:image/jpeg;base64,AA", mask: "data:image/png;base64,AA", pairs: Array.from({ length: 12 }, (_, i) => [i, i, i + 1, i + 1]), map: { k: 0.002, pa: [1, 2], fa: [0, 0] }, face: [1, 2, 3] };
    expect(parseBodyMap(JSON.stringify({ look })).look).toEqual(look);
    expect(parseBodyMap(JSON.stringify({ look: { ...look, photo: "https://example.com/x.jpg" } })).look).toBeUndefined();
    expect(parseBodyMap(JSON.stringify({ look: { ...look, pairs: [[1, 2]] } })).look).toBeUndefined();
    const back = { photo: "data:image/jpeg;base64,AA", mask: "data:image/png;base64,AA", pairs: look.pairs, sh: [1, 2], ank: [3, 4] };
    expect(parseBodyMap(JSON.stringify({ look: { ...look, back } })).look?.back).toEqual(back);
    expect(parseBodyMap(JSON.stringify({ look: { ...look, back: { ...back, sh: [1] } } })).look).toEqual(look);
    expect(parseBodyMap("{")).toEqual({ mine: [], hidden: [], where: {} });
  });
});
