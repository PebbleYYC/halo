// Body map `/health/body`: what the 3D figure shows for a day. Last night's vitals on the organ they're about (resting
// heart rate and HRV on the heart, breathing and blood oxygen on the lungs, sleep on the brain, skin temperature on the
// skin), Recovery for the figure's glow, the build from BMI and body fat, and the symptoms logged in the Journal over
// the last three days, each at its place on the body. What you tap on the figure is a Journal entry too (a symptoms
// entry with its spot, `body`), so it is listed, exported and read like everything else you log.
import type { LoggedEntryRow } from "@/data/store";
import { metricsWithLoggedBody } from "@/data/body";
import { isVitalConcern } from "@/core/algorithms/healthMonitor";
import { clock, durationShort, formatValue, type FormatKey } from "@/lib/format";
import { addDays, localMidnight } from "@/lib/time";
import { dayLabel } from "./_lib";
import { loadDays } from "./common";
import type { QueryCtx } from "./ctx";
import { getMonitor } from "./health";
import type { BodyPain, Severity } from "./log";
import type { Vital, VitalKey } from "./types";

/** One reading in an organ's sheet: its name, the value as shown (null without one), your range, and why it's flagged. */
export type BodyRow = { k: string; v: string | null; usual: string; off?: string };
export type BodyOrgan = { title: string; when: string; rows: BodyRow[]; bpm?: number | null; rpm?: number | null };
/** A place on the body in metres, as the figure draws it: x is the body's left, y up from the floor, z forward. */
export type BodySpot = [number, number, number];
/** A symptom from the Journal at its place: `head` ones are placed by where you say the headache sat. */
export type BodyMark = { id: string; region: string; head?: true; p?: BodySpot; sev: 1 | 2 | 3; from: string };

export type BodyMapVM = {
  day: string;
  /** Which figure: the female one is the same anatomy reshaped (MakeHuman's male-to-female field), with its own skin. */
  sex: "male" | "female";
  recovery: number | null;
  bmi: number | null;
  fat: number | null;
  organs: { heart: BodyOrgan; lung: BodyOrgan; brain: BodyOrgan };
  skin: { rows: BodyRow[] };
  journal: BodyMark[];
  /** What you tapped on the figure, from the Journal: the page's marks, each with the entry it is. */
  mine: PainMark[];
};
/** A spot you tapped, as the page keeps it, and the Journal entry it is saved as. */
export type PainMark = { id: string; entry: string; ts: number; region: string; p?: BodySpot; head?: true; where?: string | null; layer?: string; note?: string; sev: 1 | 2 | 3; from: string };

/** How many days of Journal symptoms the figure shows: today and the two before it. */
export const SYMPTOM_DAYS = 3;

/**
 * The Journal symptoms that sit somewhere on the body, and where. A headache is placed on the head by where you say it
 * was; the rest go to their usual place. Symptoms with no place (fatigue, fever) stay in the Journal.
 */
const PLACES: Partial<Record<string, { region: string; p?: BodySpot; head?: true }>> = {
  HEADACHE: { region: "Headache", head: true },
  BACK_PAIN: { region: "Lower back", p: [0, 1.04, -0.105] },
  SORE_THROAT: { region: "Sore throat", p: [0, 1.52, 0.055] },
  HEARTBURN: { region: "Heartburn", p: [0, 1.25, 0.105] },
  NAUSEA: { region: "Nausea", p: [0.02, 1.13, 0.11] },
  BLOATED: { region: "Bloating", p: [0, 1.06, 0.12] },
  CRAMPS: { region: "Cramps", p: [0, 0.97, 0.11] },
};
const SEV: Record<Severity, 1 | 2 | 3> = { MILD: 1, MODERATE: 2, SEVERE: 3 };

/** The marks for the Journal symptoms in `entries`, newest first; one per symptom that has a place. */
export function symptomMarks(entries: readonly Pick<LoggedEntryRow, "id" | "type" | "ts" | "day" | "data">[], today: string, timeZone: string): BodyMark[] {
  const out: BodyMark[] = [];
  for (const e of [...entries].sort((a, b) => b.ts - a.ts)) {
    if (e.type !== "symptoms") continue;
    const data = e.data as { symptoms?: string[]; headache?: Severity; body?: unknown };
    if (data.body) continue;                                                // tapped on the figure: one of `mine`
    for (const s of data.symptoms ?? []) {
      const place = PLACES[s];
      if (!place) continue;
      // Only a headache is asked how bad it was; the others show as moderate.
      const sev = s === "HEADACHE" && data.headache && data.headache in SEV ? SEV[data.headache] : 2;
      const when = `${dayLabel(e.day, today)}, ${clock(e.ts * 1000, timeZone)}`;
      out.push({ id: `${e.id}:${s}`, region: place.region, ...(place.head ? { head: true as const } : { p: place.p }), sev, from: `Journal, ${when.charAt(0).toLowerCase()}${when.slice(1)}` });
    }
  }
  return out;
}

/** What you tapped on the figure over the days shown, from their Journal entries, oldest first (the page adds to the end). */
export function painMarks(entries: readonly Pick<LoggedEntryRow, "id" | "type" | "ts" | "day" | "data">[], today: string, timeZone: string): PainMark[] {
  const out: PainMark[] = [];
  for (const e of [...entries].sort((a, b) => a.ts - b.ts)) {
    if (e.type !== "symptoms") continue;
    const data = e.data as { body?: BodyPain; pain?: Severity };
    const b = data.body;
    if (!b || typeof b.mark !== "string" || typeof b.region !== "string") continue;
    const when = `${dayLabel(e.day, today)}, ${clock(e.ts * 1000, timeZone)}`;
    out.push({
      id: b.mark, entry: e.id, ts: e.ts, region: b.region, sev: data.pain && data.pain in SEV ? SEV[data.pain] : 2,
      ...(b.p && { p: b.p }), ...(b.head && { head: true as const }), ...(b.where !== undefined && { where: b.where }), ...(b.layer && { layer: b.layer }), ...(typeof b.note === "string" && b.note && { note: b.note }),
      from: `You, ${when.charAt(0).toLowerCase()}${when.slice(1)}`,
    });
  }
  return out;
}

const FORMAT: Record<VitalKey, FormatKey> = { resp: "decimal1", spo2: "int", restingHr: "int", hrv: "int", skinTempDev: "signed1" };
const UNIT: Partial<Record<string, string>> = { rpm: " per min", bpm: " bpm", ms: " ms", "%": "%", "°C": " °C", "°F": " °F" };
const NAME: Record<VitalKey, string> = { resp: "Breathing rate", spo2: "Blood oxygen", restingHr: "Resting heart rate", hrv: "Heart rate variability", skinTempDev: "Skin temperature" };

/** A vital as one reading: the value with its unit, your range beside it, and the chip's words when it's a concern. `night` names the night in an empty row: "last night" today, "that night" on a past day. */
export function vitalRow(v: Pick<Vital, "key" | "unit" | "metric" | "range" | "status" | "chip">, night = "last night"): BodyRow {
  const value = v.metric.value;
  const fmt = FORMAT[v.key];
  const unit = UNIT[v.unit] ?? ` ${v.unit}`;
  const range = v.range ? `Your range ${formatValue(v.key === "skinTempDev" ? "signed1" : "decimal1", v.range.low)}–${formatValue(v.key === "skinTempDev" ? "signed1" : "decimal1", v.range.high)}` : "";
  const flagged = v.status !== "in_range" && v.status !== "no_data" && isVitalConcern(v.key, v.status) && v.chip;
  return { k: NAME[v.key], v: value === null ? null : `${formatValue(fmt, value)}${unit}`, usual: value === null ? `No reading ${night}` : range, ...(flagged ? { off: v.chip!.text } : {}) };
}

/** BMI from kilograms and centimetres, or null without both. */
export function bmiOf(kg: number | null | undefined, cm: number | null | undefined): number | null {
  if (!kg || !cm || kg <= 0 || cm <= 0) return null;
  return Math.round((kg / (cm / 100) ** 2) * 10) / 10;
}

/** Sleep on the brain: the night's sleep against its need, flagged when it fell an hour or more short. */
export function sleepRow(asleepMin: number | null | undefined, needMin: number | null | undefined, night = "last night"): BodyRow {
  if (asleepMin == null) return { k: "Sleep", v: null, usual: `No sleep recorded ${night}` };
  const short = needMin != null && needMin - asleepMin >= 60;
  return { k: "Sleep", v: durationShort(asleepMin), usual: needMin != null ? `You needed ${durationShort(needMin)}` : "", ...(short ? { off: "Short" } : {}) };
}

/** The Body map for `day`. */
export async function getBodyMap(day: string, ctx: QueryCtx): Promise<BodyMapVM> {
  const today = ctx.today;
  const from = addDays(day, -(SYMPTOM_DAYS - 1));
  const [monitor, rows, metrics, logged, heightCm] = await Promise.all([
    getMonitor(day, ctx),
    loadDays(ctx, day, day),
    metricsWithLoggedBody(ctx.store),
    ctx.store.loggedEntries(localMidnight(from, ctx.timeZone), 500, localMidnight(addDays(day, 1), ctx.timeZone)),
    ctx.profile.heightCm ?? ctx.store.dailyValues({ from: "latest", to: "latest" }).then((v) => v.find((x) => x.key === "height_cm")?.value ?? null),
  ]);
  const row = rows.get(day);
  const latest = (col: "weightKg" | "bodyFatPct") =>
    metrics.filter((m) => m.day <= day && Number.isFinite(m[col])).sort((a, b) => b.day.localeCompare(a.day))[0]?.[col] ?? null;
  const vital = (k: VitalKey) => monitor.vitals.find((v) => v.key === k);
  // The night in an empty row: the heading below already names a past day's night, so the rows say "that night".
  const night = day === today ? "last night" : "that night";
  const rowOf = (k: VitalKey) => {
    const v = vital(k);
    return v ? vitalRow(v, night) : { k: NAME[k], v: null, usual: `No reading ${night}` };
  };
  const when = day === today ? "Last night" : `The night before ${dayLabel(day, today).toLowerCase()}`;
  const fat = latest("bodyFatPct");
  return {
    day,
    sex: ctx.profile.sex === "female" ? "female" : "male",
    recovery: row?.recovery?.value != null ? Math.round(row.recovery.value) : null,
    bmi: bmiOf(latest("weightKg"), heightCm),
    fat: fat === null ? null : Math.round(fat * 10) / 10,
    organs: {
      heart: { title: "Heart", when, rows: [rowOf("restingHr"), rowOf("hrv")], bpm: vital("restingHr")?.metric.value ?? null },
      lung: { title: "Lungs", when, rows: [rowOf("resp"), rowOf("spo2")], rpm: vital("resp")?.metric.value ?? null },
      brain: { title: "Brain", when, rows: [sleepRow(row?.sleep?.main?.asleepMin, row?.sleep?.needMin ?? (row?.sleep ? row.sleep.needHours * 60 : null), night)] },
    },
    skin: { rows: [rowOf("skinTempDev")] },
    journal: symptomMarks(logged, today, ctx.timeZone),
    mine: painMarks(logged, today, ctx.timeZone),
  };
}

