// Which medicine the Settings › Medicines sheet edits, and the key it mounts under. Every opening gets a new key, so
// the sheet starts from the saved medicine and an edit closed without Save is dropped.
import type { MedSchedule } from "@/state/medicines";

export type MedEditor = { med: MedSchedule; key: string; opens: number };

export function openMedEditor(prev: MedEditor | null, med: MedSchedule | null, blank: () => MedSchedule): MedEditor {
  const m = med ?? blank();
  const opens = (prev?.opens ?? 0) + 1;
  return { med: m, key: `${m.id}:${opens}`, opens };
}
