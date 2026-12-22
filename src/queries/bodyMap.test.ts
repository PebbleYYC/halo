import { describe, expect, it } from "vitest";
import { bmiOf, painMarks, sleepRow, symptomMarks, vitalRow } from "./bodyMap";
import { describeEntry } from "./log";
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

describe("painMarks", () => {
  const tapped = { id: "e1", type: "symptoms", ts: 1_766_000_000, day: "2025-12-17", data: { symptoms: [], pain: "SEVERE", body: { mark: "1766000000000", region: "Left knee", p: [0.1, 0.5, 0.05] } } };
  it("gives back what was tapped on the figure as the page's mark, with its entry", () => {
    const [m] = painMarks([tapped], "2025-12-17", "UTC");
    expect(m).toMatchObject({ id: "1766000000000", entry: "e1", region: "Left knee", sev: 3, p: [0.1, 0.5, 0.05] });
    expect(m.from).toMatch(/^You, today, /);
  });
  it("keeps it off the Journal's own symptom marks, and lists it in the Journal by its place", () => {
    expect(symptomMarks([tapped], "2025-12-17", "UTC")).toEqual([]);
    expect(describeEntry("symptoms", tapped.data)).toEqual({ title: "Left knee", detail: "Severe · Body map", onMap: true });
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
  it("speaks of that night on a past day", () => {
    expect(vitalRow({ key: "resp", unit: "rpm", metric: none, range: null, status: "no_data", chip: null }, "that night").usual).toBe("No reading that night");
    expect(sleepRow(null, 460, "that night").usual).toBe("No sleep recorded that night");
    expect(sleepRow(null, 460).usual).toBe("No sleep recorded last night");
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
  it("keeps the build a whole-body model was chosen at, and only a valid one", () => {
    expect(parseBodyMap(JSON.stringify({ mine: [], hidden: [], where: {}, base: { bmi: 24.1, fat: 18 } })).base).toEqual({ bmi: 24.1, fat: 18 });
    expect(parseBodyMap(JSON.stringify({ base: { bmi: "x", fat: 18 } })).base).toBeUndefined();
    expect(parseBodyMap(JSON.stringify({ mine: [] }))).not.toHaveProperty("base");
  });
  it("starts empty from nothing or junk", () => {
    expect(parseBodyMap(null)).toEqual({ mine: [], hidden: [], where: {} });
    expect(parseBodyMap("{")).toEqual({ mine: [], hidden: [], where: {} });
  });
});
