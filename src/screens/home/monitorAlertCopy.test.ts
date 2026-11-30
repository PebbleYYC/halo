import { describe, expect, it } from "vitest";
import { monitorAlertCopy } from "./monitorAlertCopy";

describe("vitals alert copy", () => {
  it("keeps today's words", () => {
    expect(monitorAlertCopy({ kind: "flagged", count: 1, names: ["Resting heart rate"] }, true)).toEqual({
      title: "1 vital outside your normal range",
      subtitle: "Resting heart rate is outside your usual range. This can be an early sign of illness or heavy strain.",
    });
    expect(monitorAlertCopy({ kind: "flagged", count: 3, names: ["HRV", "Resting heart rate", "Skin temperature"] }, true).subtitle).toBe(
      "HRV, Resting heart rate and Skin temperature are outside your usual range. This can be an early sign of illness or heavy strain.",
    );
    expect(monitorAlertCopy({ kind: "illness", count: 3, names: [] }, true).subtitle).toMatch(/Consider an easier day\.$/);
  });

  it("speaks in the past on a past day", () => {
    expect(monitorAlertCopy({ kind: "flagged", count: 1, names: ["Resting heart rate"] }, false)).toEqual({
      title: "1 vital was outside your normal range",
      subtitle: "Resting heart rate was outside your usual range. This can be an early sign of illness or heavy strain.",
    });
    expect(monitorAlertCopy({ kind: "flagged", count: 2, names: ["HRV", "Respiratory rate"] }, false).subtitle).toMatch(/^HRV and Respiratory rate were outside/);
  });

  it("gives no advice for a past day", () => {
    const c = monitorAlertCopy({ kind: "illness", count: 3, names: [] }, false);
    expect(c.title).toBe("Your body may have been fighting something");
    expect(c.subtitle).not.toMatch(/easier day/);
  });
});
