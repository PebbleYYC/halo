import type { SourcePolicy } from "@/health/sourcePolicy";

type SwitchSteps = {
  /** Ticks the choice in the list at once. */
  show: (p: SourcePolicy) => void;
  save: (p: SourcePolicy) => Promise<void>;
  /** The toast and the re-import, once the choice is stored. */
  done: (p: SourcePolicy) => void;
};

/**
 * One switch of the "Use data from" choice, shared by the list and the "Use Fitbit first" button so both tick the
 * same row. Picking what is already ticked does nothing. Returns whether it switched.
 */
export async function switchSourcePolicy(shown: SourcePolicy | null, next: SourcePolicy, steps: SwitchSteps): Promise<boolean> {
  if (next === shown) return false;
  steps.show(next);
  await steps.save(next);
  steps.done(next);
  return true;
}
