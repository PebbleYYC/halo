import { describe, expect, it } from "vitest";
import { bumpJournal, journalKey, journalVersion, logKey } from "./state";

// Journal's reads are cached under these keys: every journal or log write must call bumpJournal(), or it stays hidden
// until the next scoring run (a medicine reminder's Taken does, through onMedTaken in background/links.ts).
describe("journal cache keys", () => {
  it("change with the day, the source and every write", () => {
    const v = journalVersion();
    const before = [journalKey("2026-12-13", v), logKey("2026-12-13", false, v)];
    expect(journalKey("2026-12-12", v)).not.toBe(before[0]);
    expect(logKey("2026-12-13", true, v)).not.toBe(before[1]);
    bumpJournal();
    expect(journalVersion()).toBe(v + 1);
    expect(journalKey("2026-12-13", journalVersion())).not.toBe(before[0]);
    expect(logKey("2026-12-13", false, journalVersion())).not.toBe(before[1]);
  });

  it("are the same for the same read, so Today's warm-up is reused", () => {
    const v = journalVersion();
    expect(journalKey("2026-12-13", v)).toBe(journalKey("2026-12-13", v));
    expect(logKey("2026-12-13", false, v)).toBe(logKey("2026-12-13", false, v));
  });
});
