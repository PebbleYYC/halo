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
