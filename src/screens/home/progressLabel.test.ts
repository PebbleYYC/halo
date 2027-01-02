import { describe, expect, it } from "vitest";
import { progressLabel } from "./progressLabel";

const at = (step: string, done = 0, total = 0) => progressLabel({ step, done, total });

describe("sync progress line", () => {
  it("names Health Connect types in plain words", () => {
    expect(at("read:HeartRateVariabilityRmssd", 3, 12)).toBe("Reading HRV · 3/12");
    expect(at("read:Vo2Max")).toBe("Reading VO2 max");
    expect(at("read:TotalCaloriesBurned")).toBe("Reading calories");
  });

  it("names Google jobs in plain words", () => {
    expect(at("read:RunVo2Max")).toBe("Reading run VO2 max");
    expect(at("read:Ecg")).toBe("Reading ECG");
  });

  it("falls back to the split code name", () => {
    expect(at("read:RestingHeartRate")).toBe("Reading resting heart rate");
    expect(at("read:SomethingNew")).toBe("Reading something new");
  });

  it("keeps day reads and scoring steps", () => {
    expect(at("read:day:2027-01-01", 1, 30)).toBe("Reading Health Connect · 1/30");
    expect(at("stage2", 4, 30)).toBe("Scoring Recovery, Sleep and Strain · 4/30");
    expect(at("unknown")).toBe("unknown");
  });
});
