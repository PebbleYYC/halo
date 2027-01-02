// The sync progress line's text, shared by the first-import screen, More and Settings. Pure, so it is tested alone.

const STEP_LABEL: Record<string, string> = {
  write: "Saving your data",
  done: "Imported",
  stage1: "Scoring your days",
  stage2: "Scoring Recovery, Sleep and Strain",
  journal: "Matching your journal",
};

/** Data names in Halo's own words, for Health Connect record types (src/health/connect.ts) and Google job labels
 *  (src/google/sync.ts). Anything missing reads as its code name split into words. */
const DATA_LABEL: Record<string, string> = {
  SleepSession: "sleep",
  HeartRateVariabilityRmssd: "HRV",
  HeartRateVariability: "HRV",
  HeartRateVariabilityRange: "HRV range",
  OxygenSaturation: "blood oxygen",
  ExerciseSession: "workouts",
  TotalCaloriesBurned: "calories",
  ActiveCaloriesBurned: "active calories",
  Vo2Max: "VO2 max",
  CardioFitness: "VO2 max",
  RunVo2Max: "run VO2 max",
  FloorsClimbed: "floors",
  ElevationGained: "elevation",
  Hydration: "water",
  Nutrition: "food",
  MenstruationPeriod: "periods",
  MenstruationFlow: "period flow",
  IntermenstrualBleeding: "spotting",
  OvulationTest: "ovulation tests",
  Ecg: "ECG",
};

/** A sync or scoring step ("read:HeartRate", "stage2"…) as a short line: "Reading heart rate · 3/12". */
export function progressLabel(p: { step: string; done: number; total: number }): string {
  const step = p.step.startsWith("read:day:")
    ? "Reading Health Connect"
    : p.step.startsWith("read:")
      ? `Reading ${dataLabel(p.step.slice(5))}`
      : (STEP_LABEL[p.step] ?? p.step);
  return p.total > 0 ? `${step} · ${p.done}/${p.total}` : step;
}

function dataLabel(name: string): string {
  return DATA_LABEL[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}
