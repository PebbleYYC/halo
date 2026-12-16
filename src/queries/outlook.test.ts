import { describe, expect, it } from "vitest";
import type { ChargeDriver } from "@/core/scoring/drivers";
import { minutesText, outlookText, type OutlookInput } from "./outlook";

const driver = (label: ChargeDriver["label"], deltaPoints: number): ChargeDriver => ({ label, deltaPoints, value: 0, baseline: 0, unit: "PERCENT", verdict: "ABOVE_BASELINE_SUPPORTING" });
const base: OutlookInput = { review: false, isToday: true, recovery: null, drivers: [], asleepMin: null, needMin: null, strain: null, target: null, activities: [], stress: null, bedtime: null };

describe("outlookText, morning", () => {
  it("leads with the verdict and its main reason, then sleep, then what to do", () => {
    const o = outlookText({ ...base, recovery: 78, drivers: [driver("HEART_RATE_VARIABILITY", 9), driver("RESTING_HEART_RATE", -2)], asleepMin: 452, needMin: 470, target: [12, 14.5] });
    expect(o).toEqual({
      kind: "outlook",
      title: "Your daily outlook",
      body: "You’re well recovered (78%): your HRV is above your normal. You got the 7 h 32 min of sleep you needed. A good day for a harder session: today calls for a moderate-to-strenuous day (12.0–14.5).",
    });
  });

  it("on a red day says why, how much sleep was missing, and to keep it light with a bedtime", () => {
    const o = outlookText({ ...base, recovery: 28, drivers: [driver("RESTING_HEART_RATE", -12)], asleepMin: 360, needMin: 480, target: [4, 8], bedtime: "22:15" });
    expect(o?.body).toBe("Your body is still recovering (28%): your resting heart rate is higher than usual. You slept 6 h, 2 h less than you needed. Keep today light and be asleep by 22:15.");
  });

  it("leaves out a reason that barely moved the score", () => {
    expect(outlookText({ ...base, recovery: 50, drivers: [driver("HEART_RATE_VARIABILITY", 1)] })?.body).toBe("You’re about at your usual level (50%).");
  });

  it("plans for the rest of the day when a usual rest of it is known", () => {
    const green = { ...base, recovery: 80, target: [10.4, 13] as [number, number], strain: 4 };
    expect(outlookText({ ...green, rest: 7 })?.body).toContain("Today calls for a moderate day (10.4–13.0), and a typical day gets you there, so there’s no need for a workout.");
    expect(outlookText({ ...green, rest: 10 })?.body).toContain("a typical day would take you past that, so take it easy.");
    expect(outlookText({ ...green, rest: 2 })?.body).toContain("A good day for a harder session");
  });

  it("compares Strain with its target as shown, to one decimal", () => {
    const ev2 = { ...base, review: true, recovery: 41, target: [8.2, 10.26] as [number, number], strain: 10.34, activities: [] };
    expect(outlookText(ev2)?.body).toContain("You landed in your target: Strain 10.3 of 8.2 to 10.3");
    expect(outlookText({ ...ev2, strain: 10.6 })?.body).toContain("Right about on target, just over it");
    expect(outlookText({ ...ev2, strain: 7.9 })?.body).toContain("Right about on target, just under it");
    expect(outlookText({ ...ev2, strain: 12 })?.body).toContain("You pushed past your target");
  });

  it("says nothing with no data", () => {
    expect(outlookText(base)).toBeNull();
  });
});

describe("outlookText, evening", () => {
  const ev = { ...base, review: true, target: [9.3, 11.7] as [number, number] };
  it("compares Strain with the target and names the longest activity", () => {
    expect(outlookText({ ...ev, strain: 11.2, activities: [{ name: "Run", minutes: 42 }] })?.body).toBe("You landed in your target: Strain 11.2 of 9.3 to 11.7, including run (42 min).");
    expect(outlookText({ ...ev, strain: 14.1 })?.body).toBe("You pushed past your target: Strain 14.1 against 9.3 to 11.7.");
    expect(outlookText({ ...ev, strain: 5, isToday: false })?.body).toBe("A lighter day: Strain 5.0, under your 9.3 to 11.7 target.");
  });

  it("describes the stress mix and its peak, then tonight's bedtime", () => {
    const o = outlookText({ ...ev, strain: 10, stress: { lowMin: 300, mediumMin: 70, highMin: 25, longestHigh: { at: "14:10", minutes: 20 } }, bedtime: "22:40" });
    expect(o?.body).toBe(
      "You landed in your target: Strain 10.0 of 9.3 to 11.7. While you were still, the day has been mostly calm: 5 h low, 1 h 10 min medium, 25 min high stress. Your most stressful stretch was 20 min around 14:10. To recover for tomorrow, aim to be asleep by 22:40.",
    );
  });

  it("calls a day stressful only once stress has run as long as calm, and skips a thin stress record", () => {
    expect(outlookText({ ...ev, stress: { lowMin: 50, mediumMin: 40, highMin: 60, longestHigh: null } })?.body).toContain("the day has been stressful");
    // More calm than stress is not a stressful day, however the stressed minutes stack up.
    expect(outlookText({ ...ev, stress: { lowMin: 165, mediumMin: 27, highMin: 73, longestHigh: null } })?.body).toContain("the day has been mostly calm, with stressful stretches");
    expect(outlookText({ ...ev, stress: { lowMin: 100, mediumMin: 50, highMin: 60, longestHigh: null } })?.body).toContain("the day has been a mix of calm and busy, with stressful stretches");
    expect(outlookText({ ...ev, stress: { lowMin: 10, mediumMin: 5, highMin: 5, longestHigh: null } })).toBeNull();
  });

  it("follows where Strain already stands in the morning outlook, and what kind of day it was in the review", () => {
    const am = { ...ev, review: false, recovery: 80, target: [8, 12] as [number, number] };
    expect(outlookText({ ...am, strain: 14.2 })?.body).toContain("You’ve already gone past today’s target");
    expect(outlookText({ ...am, strain: 9 })?.body).toContain("You’ve already reached today’s light-to-moderate day");
    expect(outlookText({ ...am, strain: 2 })?.body).toContain("A good day for a harder session");
    // Five hours focused and 25 minutes stressed is a focused day, not a stressful one.
    expect(outlookText({ ...ev, stress: { lowMin: 20, mediumMin: 300, highMin: 25, longestHigh: null } })?.body).toContain("the day has been mostly focused");
    expect(outlookText({ ...ev, stress: { lowMin: 0, mediumMin: 60, highMin: 0, longestHigh: null } })?.body).not.toContain("stressful");
    expect(outlookText({ ...ev, stress: null, bedtime: "22:40", bedtimePassed: true })?.body).toContain("as soon as you can");
  });
});

describe("minutesText", () => {
  it("reads hours and minutes", () => {
    expect([minutesText(45), minutesText(60), minutesText(70)]).toEqual(["45 min", "1 h", "1 h 10 min"]);
  });
});

describe("outlook while unwell", () => {
  it("says low numbers are expected and advises rest, with no strain target", () => {
    const t = outlookText({ review: false, isToday: true, recovery: 22, drivers: [], asleepMin: 480, needMin: 480, strain: 2, target: [5, 8], activities: [], stress: null, bedtime: "21:30", sick: true });
    expect(t?.body).toContain("You’re unwell (22%)");
    expect(t?.body).toContain("Rest today and be asleep by 21:30");
    expect(t?.body).not.toContain("Strain");
  });
});
