// Save with nothing changed stores no edit and rescores nothing (#323).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { draftUnchanged } from "./editActivityDraft";

const synced = { type: "run", name: null, startTs: 1_000, endTs: 4_600, edited: false, imported: null };
const asOpened = { type: "run", name: "", startTs: 1_000, lengthS: 3_600 };

describe("draftUnchanged", () => {
  it("is true for the sheet as it opened", () => {
    expect(draftUnchanged(synced, asOpened)).toBe(true);
    expect(draftUnchanged({ ...synced, name: "Hill run" }, { ...asOpened, name: "Hill run " })).toBe(true);
  });

  it("is false once any field changes", () => {
    expect(draftUnchanged(synced, { ...asOpened, type: "walk" })).toBe(false);
    expect(draftUnchanged(synced, { ...asOpened, name: "Hill run" })).toBe(false);
    expect(draftUnchanged(synced, { ...asOpened, startTs: 1_300 })).toBe(false);
    expect(draftUnchanged(synced, { ...asOpened, lengthS: 3_900 })).toBe(false);
  });

  it("the sheet checks it before storing an edit", () => {
    const sheet = readFileSync(new URL("./EditActivitySheet.tsx", import.meta.url), "utf8");
    const save = sheet.slice(sheet.indexOf("const save = async"), sheet.indexOf("const restore = async"));
    expect(save.indexOf("draftUnchanged(")).toBeGreaterThan(-1);
    expect(save.indexOf("draftUnchanged(")).toBeLessThan(save.indexOf("setExerciseEdit("));
  });
});
