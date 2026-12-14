import { describe, expect, it } from "vitest";
import type { DayRow } from "./common";
import type { Metric } from "@/lib/reasons";
import { coach, coachTitle } from "./strain";

const m = (value: number): Metric<number> => ({ value, reason: null }) as Metric<number>;
const row = (recovery: number) => ({ recovery: { value: recovery } }) as unknown as DayRow;
const target = { low: 5.5, high: 8.2 };

describe("Strain Coach on a low-Recovery day", () => {
  it("asks for a light day only while that is still possible", () => {
    expect(coachTitle(m(2), target, row(17))).toBe("Keep strain light");
    expect(coach(m(2), target, row(17))).toBe("Your body needs rest today. Keep strain between 5.5 and 8.2.");
    expect(coach(m(6), target, row(17))).toContain("already inside the target of 5.5 to 8.2");
  });

  it("says so once the day is past its target, rather than asking to stay inside it", () => {
    expect(coachTitle(m(8.9), target, row(17))).toBe("Past your target");
    expect(coach(m(8.9), target, row(17))).toBe("Your body needed rest today and you are past the target of 5.5 to 8.2. Prioritise sleep tonight to recover.");
  });

  it("is unchanged on a normal day", () => {
    expect(coachTitle(m(2), target, row(70))).toBe("Room for more strain");
    expect(coachTitle(m(7), target, row(70))).toBe("In your optimal range");
    expect(coachTitle(m(9), target, row(70))).toBe("Past your target");
  });
});

describe("Strain Coach on a past day", () => {
  it("tells where the day ended, with no today or tonight", () => {
    const below = coach(m(6.2), { low: 9, high: 12 }, row(70), false, true);
    expect(below).toBe("You finished at 6.2, under the target of 9.0 to 12.0.");
    expect(coach(m(7), target, row(17), false, true)).toBe("Your body needed rest that day. You finished at 7.0, inside the target of 5.5 to 8.2.");
    expect(coach(m(9), target, row(70), false, true)).toContain("past the target");
    for (const v of [2, 7, 9]) {
      for (const r of [17, 70]) expect(`${coachTitle(m(v), target, row(r), false, true)} ${coach(m(v), target, row(r), false, true)}`).not.toMatch(/today|tonight/i);
    }
  });

  it("titles the day by where it ended", () => {
    expect(coachTitle(m(2), target, row(17), false, true)).toBe("Below your target");
    expect(coachTitle(m(7), target, row(70), false, true)).toBe("In your optimal range");
    expect(coachTitle(m(9), target, row(70), false, true)).toBe("Above your target");
  });
});

describe("Strain Coach on where a usual rest of today ends", () => {
  const t = { low: 10.4, high: 13 };
  it("doesn't ask for a workout in the morning when an ordinary day reaches the target", () => {
    expect(coachTitle(m(4), t, row(80), false, false, 7)).toBe("On track for your target");
    expect(coach(m(4), t, row(80), false, false, 7)).toBe(
      "Your target today is 10.4 to 13.0. You are at 4.0. A usual rest of the day takes you to about 11.0, inside it, so an ordinary day gets you there. A workout would likely take you past it.",
    );
  });
  it("counts the minutes from where the day will end", () => {
    expect(coach(m(4), t, row(80), false, false, 4)).toContain("about 8.0, so about 20 minutes of moderate activity on top");
  });
  it("says to keep it light when an ordinary day goes past the target", () => {
    expect(coachTitle(m(6), t, row(80), false, false, 8)).toBe("Keep strain light");
    expect(coach(m(11), t, row(80), false, false, 3)).toContain("past it, so keep the rest of today easy");
  });
  it("is the old advice without enough history", () => {
    expect(coach(m(4), t, row(80))).toContain("so about 50 minutes of moderate activity would put you in range");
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
