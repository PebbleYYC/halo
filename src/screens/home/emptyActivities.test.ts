// An empty day's activities read the same on every screen (#199): screens use the shared copy, not their own.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("empty activities copy", () => {
  it("Today, Activities and Strain all use NO_ACTIVITIES_TODAY", () => {
    for (const path of ["./sections.tsx", "../detail/ActivitiesScreen.tsx", "../detail/StrainScreen.tsx"]) {
      expect(src(path)).toContain("NO_ACTIVITIES_TODAY");
    }
  });

  it("Strain keeps the past-day copy for other days", () => {
    expect(src("../detail/StrainScreen.tsx")).toContain("vm.isToday ? NO_ACTIVITIES_TODAY : NO_ACTIVITIES");
  });

  it("no screen spells out its own empty-workouts line", () => {
    for (const path of ["./sections.tsx", "../detail/ActivitiesScreen.tsx", "../detail/StrainScreen.tsx"]) {
      expect(src(path)).not.toMatch(/Workouts appear|No activities (yet today|on this day)/);
    }
  });
});
