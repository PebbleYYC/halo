import { describe, expect, it } from "vitest";
import { notesChanged } from "./instructions";

describe("notesChanged", () => {
  it("sees a new or edited note", () => {
    expect(notesChanged("Short and direct.", null)).toBe(true);
    expect(notesChanged("Short.", "Short and direct.")).toBe(true);
  });
  it("sees a cleared note", () => {
    expect(notesChanged("  ", "Short and direct.")).toBe(true);
  });
  it("ignores what saving would trim away", () => {
    expect(notesChanged(" Short and direct.\n", "Short and direct.")).toBe(false);
    expect(notesChanged("", null)).toBe(false);
    expect(notesChanged("  ", undefined)).toBe(false);
  });
});
