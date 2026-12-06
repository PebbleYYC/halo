import { describe, expect, it } from "vitest";
import { checkedInDays, checkInCaption, planCheckIns } from "./checkInPlan";

// Device-clock dates: 2026-12-06 07:00 local.
const NOW = new Date(2026, 11, 6, 7, 0);
const none = new Set<string>();

describe("planCheckIns", () => {
  it("a morning time asks about yesterday and opens yesterday's journal", () => {
    const [first, second] = planCheckIns(8, 0, NOW, none);
    expect(first.at).toEqual(new Date(2026, 11, 6, 8, 0));
    expect(first.day).toBe("2026-12-05");
    expect(first.body).toBe("How was yesterday? Log it before today’s Recovery.");
    expect(first.url).toBe("pulse://journal?d=2026-12-05");
    expect(second.day).toBe("2026-12-06");
  });

  it("from noon on it asks about today", () => {
    const [first] = planCheckIns(21, 0, NOW, none);
    expect(first.at).toEqual(new Date(2026, 11, 6, 21, 0));
    expect(first.day).toBe("2026-12-06");
    expect(first.body).toBe("How was today? Take a minute for your check-in.");
    expect(first.url).toBe("pulse://journal?d=2026-12-06");
  });

  it("skips a day already checked in, and keeps the rest", () => {
    const morning = planCheckIns(8, 0, NOW, new Set(["2026-12-05"]));
    expect(morning[0].day).toBe("2026-12-06");
    expect(morning[0].at).toEqual(new Date(2026, 11, 7, 8, 0));
    const evening = planCheckIns(21, 0, NOW, new Set(["2026-12-06"]));
    expect(evening[0].day).toBe("2026-12-07");
  });

  it("a time already past today starts tomorrow; one reminder per day, each its own id", () => {
    const slots = planCheckIns(6, 30, NOW, none);
    expect(slots[0].at).toEqual(new Date(2026, 11, 7, 6, 30));
    expect(slots).toHaveLength(14);
    expect(new Set(slots.map((s) => s.id)).size).toBe(14);
  });
});

describe("checkInCaption", () => {
  it("says which day the reminder covers", () => {
    expect(checkInCaption(7)).toBe("Every day; asks about yesterday");
    expect(checkInCaption(12)).toBe("Every day; asks about today");
    expect(checkInCaption(null)).toBe("Every day; opens the Journal");
  });
});

describe("checkedInDays", () => {
  it("a day with only a medicine row still gets its reminder; any other tag counts", () => {
    const done = checkedInDays(
      [
        { day: "2026-12-05", tag: "med_ibuprofen" },
        { day: "2026-12-06", tag: "med_ibuprofen" },
        { day: "2026-12-06", tag: "alcohol" },
        { day: "2026-12-03", tag: "sauna" },
      ],
      "2026-12-05",
    );
    expect([...done]).toEqual(["2026-12-06"]);
    expect(planCheckIns(8, 0, NOW, done)[0].day).toBe("2026-12-05");
  });
});
