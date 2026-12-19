// The Edit activity sheet names the source Halo reads workouts from, not Fitbit (#253).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deleteActivityMessage, sourceVersionLabel } from "./sourceCopy";

describe("edit activity source copy", () => {
  it("names Google Health or Health Connect", () => {
    expect(sourceVersionLabel("google", "Run, 07:00")).toBe("Use Google Health’s version (Run, 07:00)");
    expect(sourceVersionLabel("health_connect", "Run, 07:00")).toBe("Use Health Connect’s version (Run, 07:00)");
    expect(deleteActivityMessage("google")).toBe("It leaves your scores, lists and charts on this phone. Google Health keeps its copy.");
    expect(deleteActivityMessage("health_connect")).toBe("It leaves your scores, lists and charts on this phone. Health Connect keeps its copy.");
  });

  it("the sheet uses the shared copy and never says Fitbit", () => {
    const sheet = readFileSync(new URL("../detail/EditActivitySheet.tsx", import.meta.url), "utf8");
    expect(sheet).toContain("sourceVersionLabel(app.source");
    expect(sheet).toContain("deleteActivityMessage(app.source)");
    expect(sheet).not.toMatch(/Fitbit(’|'s| keeps)/);
  });
});
