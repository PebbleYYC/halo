// An empty day's activities read the same on every screen (#199): screens use the shared copy, not their own.
// The copy names where Halo reads workouts from (#239).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { noActivitiesToday } from "./sourceCopy";

const src = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("empty activities copy", () => {
  it("Today, Activities and Strain all use noActivitiesToday with the app's source", () => {
    for (const path of ["./sections.tsx", "../detail/ActivitiesScreen.tsx", "../detail/StrainScreen.tsx"]) {
      expect(src(path)).toContain("noActivitiesToday(source)");
    }
  });

  it("Strain keeps the past-day copy for other days", () => {
    expect(src("../detail/StrainScreen.tsx")).toContain("vm.isToday ? noActivitiesToday(source) : NO_ACTIVITIES");
  });

  it("no screen spells out its own empty-workouts line", () => {
    for (const path of ["./sections.tsx", "../detail/ActivitiesScreen.tsx", "../detail/StrainScreen.tsx"]) {
      expect(src(path)).not.toMatch(/Workouts appear|No activities (yet today|on this day)/);
    }
  });

  it("names the source Halo reads from", () => {
    expect(noActivitiesToday("google")).toBe("No activities yet today. Workouts appear once they reach Google Health.");
    expect(noActivitiesToday("health_connect")).toBe("No activities yet today. Workouts appear once they reach Health Connect.");
    expect(noActivitiesToday(null)).toContain("Health Connect");
  });

  it("the No band note points to Today, not Home", () => {
    const info = src("./info.tsx");
    expect(info).toContain("Today shows what your phone counts");
    expect(info).not.toContain("Home shows");
  });
});
