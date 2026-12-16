import { describe, expect, it } from "vitest";
import type { DayRow } from "./common";
import type { Metric } from "@/lib/reasons";
import { coach, coachTitle } from "./strain";

const m = (value: number): Metric<number> => ({ value, reason: null }) as Metric<number>;
const row = (recovery: number) => ({ recovery: { value: recovery } }) as unknown as DayRow;
const target = { low: 5.5, high: 8.2 };

describe("Strain Coach on a low-Recovery day", () => {
  it("asks for a light day only while that is still possible", () => {
    expect(coachTitle(m(2), target, row(17))).toBe("Take it easy today");
    expect(coach(m(2), target, row(17))).toBe("Your body needs rest today. Keep it to a light day (5.5–8.2) at most.");
    expect(coach(m(6), target, row(17))).toContain("you’ve already done enough");
  });

  it("says so once the day is past its target, rather than asking to stay inside it", () => {
    expect(coachTitle(m(8.9), target, row(17))).toBe("You’ve done enough today");
    expect(coach(m(8.9), target, row(17))).toBe("You’ve gone past today’s target. Get to bed early tonight to recover.");
  });

  it("titles a normal day by where it stands", () => {
    expect(coachTitle(m(2), target, row(70))).toBe("Room for more today");
    expect(coachTitle(m(7), target, row(70))).toBe("Right on target");
    expect(coachTitle(m(9), target, row(70))).toBe("You’ve done enough today");
  });
});

describe("Strain Coach on a past day", () => {
  it("tells where the day ended, with no today or tonight", () => {
    expect(coach(m(6.2), { low: 9, high: 12 }, row(70), false, true)).toBe("That day called for a light-to-moderate day (9.0–12.0), and you finished under it at 6.2.");
    expect(coach(m(7), target, row(17), false, true)).toBe("Your body needed rest that day. That day called for a light day (5.5–8.2), and you landed in it at 7.0.");
    expect(coach(m(9), target, row(70), false, true)).toContain("went past it");
    for (const v of [2, 7, 9]) {
      for (const r of [17, 70]) expect(`${coachTitle(m(v), target, row(r), false, true)} ${coach(m(v), target, row(r), false, true)}`).not.toMatch(/today|tonight/i);
    }
  });

  it("titles the day by where it ended", () => {
    expect(coachTitle(m(2), target, row(17), false, true)).toBe("Below your target");
    expect(coachTitle(m(7), target, row(70), false, true)).toBe("Right on target");
    expect(coachTitle(m(9), target, row(70), false, true)).toBe("Above your target");
  });
});

describe("Strain Coach on where a usual rest of today ends", () => {
  const t = { low: 10.4, high: 13 };
  it("doesn't ask for a workout in the morning when an ordinary day reaches the target", () => {
    expect(coachTitle(m(4), t, row(80), false, false, 7)).toBe("On track today");
    expect(coach(m(4), t, row(80), false, false, 7)).toBe("Today calls for a moderate day (10.4–13.0). A typical day gets you there on its own, so there’s no need for a workout.");
  });
  it("counts the minutes from where the day will end", () => {
    expect(coach(m(4), t, row(80), false, false, 4)).toBe("Today calls for a moderate day (10.4–13.0). A typical day falls a little short, so add about 20 minutes of brisk activity.");
  });
  it("says to take it easy when an ordinary day goes past the target", () => {
    expect(coachTitle(m(6), t, row(80), false, false, 8)).toBe("Take it easy today");
    expect(coach(m(6), { low: 8.2, high: 10.3 }, row(41), false, false, 9)).toBe("Today calls for a light-to-moderate day (8.2–10.3). A typical day would take you past that, so take it easy and let your body recover.");
    expect(coach(m(11), t, row(80), false, false, 3)).toContain("so ease off from here");
  });
  it("counts from now without enough history", () => {
    expect(coach(m(4), t, row(80))).toBe("Today calls for a moderate day (10.4–13.0). About 50 minutes of brisk activity would get you there.");
  });
});

describe("usualRest", () => {
  it("is the median Strain still to come on worn days, from each day's share done by now", async () => {
    const { usualRest } = await import("./strain");
    const { toStrain } = await import("./common");
    const { addDays } = await import("@/lib/time");
    const day = "2026-12-08";
    const rows = new Map<string, DayRow>();
    const share = new Map<string, number>();
    for (let k = 1; k <= 8; k++) {
      const d = addDays(day, -k);
      rows.set(d, { day: d, s1: { effort: 1, hrCount: 100 } } as unknown as DayRow);
      share.set(d, 0.25);
    }
    // A big day (a weekly game) doesn't set the usual: it is the median.
    rows.set(addDays(day, -9), { day: addDays(day, -9), s1: { effort: 50, hrCount: 100 } } as unknown as DayRow);
    share.set(addDays(day, -9), 0.25);
    expect(usualRest(rows, day, [{ day: addDays(day, -9) }], share)).toBeCloseTo(toStrain(1) * 0.75);
    expect(usualRest(rows, day, [], null)).toBeNull();
  });
});

describe("Strain against its target, as shown", () => {
  it("is inside a target whose top rounds to the same 10.3", () => {
    const t = { low: 8.2, high: 10.26 };
    expect(coachTitle(m(10.34), t, row(41), false, true)).toBe("Right on target");
    expect(coach(m(10.34), t, row(41), false, true)).toContain("landed in it at 10.3");
  });
});

describe("Strain just over or just under its target", () => {
  const t = { low: 8.2, high: 10.3 };
  it("is about on target, not blown past or lazy", () => {
    expect(coachTitle(m(10.6), t, row(41), false, true)).toBe("Right on target");
    expect(coach(m(10.6), t, row(41), false, true)).toContain("finished just over it at 10.6");
    expect(coach(m(7.9), t, row(41), false, true)).toContain("finished just under it at 7.9");
    expect(coachTitle(m(10.6), t, row(41))).toBe("Right on target");
    expect(coach(m(10.6), t, row(41))).toContain("just over today’s target");
    expect(coach(m(11.5), t, row(41))).toContain("gone past today’s target");
  });
});
