import { describe, expect, it } from "vitest";
import type { MedSchedule } from "@/state/medicines";
import { openMedEditor } from "./medEditor";

const saved: MedSchedule = { id: "a", name: "Melatonin", dose: "3 mg", times: ["21:00"], days: [], remind: true };
let n = 0;
const blank = (): MedSchedule => ({ id: `new${++n}`, name: "", dose: "", times: ["08:00"], days: [], remind: true });

describe("openMedEditor", () => {
  it("gives the same medicine a new key on every opening, so an unsaved draft is dropped", () => {
    const first = openMedEditor(null, saved, blank);
    const again = openMedEditor(first, saved, blank);
    expect(again.key).not.toBe(first.key);
    expect(again.med).toBe(saved);
  });

  it("starts Add a medicine blank", () => {
    const e = openMedEditor(openMedEditor(null, saved, blank), null, blank);
    expect(e.med.name).toBe("");
    expect(e.med.id).not.toBe(saved.id);
  });
});
