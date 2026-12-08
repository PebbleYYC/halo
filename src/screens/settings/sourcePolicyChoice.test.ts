import { describe, expect, it } from "vitest";
import type { SourcePolicy } from "@/health/sourcePolicy";
import { switchSourcePolicy } from "./sourcePolicyChoice";

/** Runs switches in order against one shown value, as the Settings screen does. */
function screen(start: SourcePolicy | null) {
  const calls: string[] = [];
  let shown = start;
  const pick = (p: SourcePolicy) =>
    switchSourcePolicy(shown, p, {
      show: (v) => {
        shown = v;
        calls.push(`show ${v}`);
      },
      save: async (v) => {
        calls.push(`save ${v}`);
      },
      done: (v) => calls.push(`reimport ${v}`),
    });
  return { pick, calls, shown: () => shown };
}

describe("switchSourcePolicy", () => {
  it("ticks Fitbit first at once after the one-tap switch", async () => {
    const s = screen("fitbit_only");
    expect(await s.pick("fitbit_first")).toBe(true);
    expect(s.shown()).toBe("fitbit_first");
    expect(s.calls).toEqual(["show fitbit_first", "save fitbit_first", "reimport fitbit_first"]);
  });

  it("switches back to Fitbit only right after", async () => {
    const s = screen("fitbit_only");
    await s.pick("fitbit_first");
    expect(await s.pick("fitbit_only")).toBe(true);
    expect(s.shown()).toBe("fitbit_only");
    expect(s.calls.at(-1)).toBe("reimport fitbit_only");
  });

  it("does nothing for the choice already ticked", async () => {
    const s = screen("all");
    expect(await s.pick("all")).toBe(false);
    expect(s.calls).toEqual([]);
  });

  it("switches before the stored choice has loaded", async () => {
    const s = screen(null);
    expect(await s.pick("fitbit_first")).toBe(true);
    expect(s.shown()).toBe("fitbit_first");
  });
});
