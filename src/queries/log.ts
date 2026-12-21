// Journal's Log section (spec §11 LG1), ported from Halo's src/lib/log.ts (the choices the sheets offer),
// src/server/log.ts (the stored entries) and src/server/queries/log.ts (the view model).
//
// mobile: the web writes each entry to Google Health and mirrors it in `logged_entries`. Halo for Android never writes
// to Health Connect (it asks for no write permission), so every entry is kept on the phone only, in the Store's
// logged entries, exactly as the web's demo mode keeps them: every type's access is "demo" (kept in Halo) and
// `atGoogle` is always false.
import type { LoggedEntryRow, Store } from "@/data/store";
import { isMedicineTag, medicineTag } from "@/lib/medicine";
import { addDays, localDay, localMidnight } from "@/lib/time";
import { FORMATS, LOG_TYPES, type LoggedEntry, type LogType } from "./_lib";
import { type QueryCtx, todayOf } from "./common";
import { type FoodData, nutritionOn } from "./food";
import { fluidText, METRIC, type Units, weightText } from "@/lib/units";
import { unitsOf } from "./units";

export { LOG_TYPES, type LoggedEntry, type LogType } from "./_lib";

// lib/log.ts

/** Types Google lets Halo read back: the sync brings them home, so totals come from the sync, not this log. */
export const READABLE: ReadonlySet<LogType> = new Set(["hydration-log", "nutrition-log", "weight", "body-fat"]);

/** Cycle tracking: never offered, shown or accepted on a male profile. */
export const CYCLE: ReadonlySet<LogType> = new Set(["menstrual-period", "ovulation-test"]);

/** One sheet per kind; Weight writes weight and, when given, body fat. */
export const LOG_KINDS = ["water", "food", "weight", "spo2", "medicine", "mood", "symptoms", "period", "ovulation"] as const;
export type LogKind = (typeof LOG_KINDS)[number];
export const KIND_TYPES: Record<LogKind, LogType[]> = {
  water: ["hydration-log"],
  food: ["nutrition-log"],
  weight: ["weight", "body-fat"],
  // mobile: the Google Health app doesn't share blood oxygen with Health Connect, so the Fitbit app's morning reading
  // is typed in here and counts like a synced one (src/data/body.ts).
  spo2: ["oxygen-saturation"],
  medicine: ["medication"],
  mood: ["moods"],
  symptoms: ["symptoms"],
  period: ["menstrual-period"],
  ovulation: ["ovulation-test"],
};
export const KIND_LABEL: Record<LogKind, string> = {
  water: "Water",
  food: "Food",
  weight: "Weight",
  spo2: "Blood oxygen",
  medicine: "Medicine",
  mood: "Mood",
  symptoms: "Symptoms",
  period: "Period",
  ovulation: "Ovulation test",
};
export const isCycleKind = (k: LogKind) => k === "period" || k === "ovulation";

export const WATER_STEPS = [250, 500] as const;
/** The quick-add amounts in US fluid ounces (a cup and a pint), for Settings › Units › Water in fl oz; stored as whole ml. */
export const WATER_STEPS_FL_OZ = [8, 16] as const;

export const MEALS = [
  ["BREAKFAST", "Breakfast"],
  ["LUNCH", "Lunch"],
  ["DINNER", "Dinner"],
  ["SNACK", "Snack"],
] as const;
export type Meal = (typeof MEALS)[number][0];

/** Google's valence enum, in the order the sheet shows it. */
export const VALENCES = [
  ["UNPLEASANT", "Unpleasant"],
  ["BASELINE", "Neutral"],
  ["PLEASANT", "Pleasant"],
] as const;
export type Valence = (typeof VALENCES)[number][0];

/** A short list from Google's 70-odd moods: the ones a daily log reaches for. No NEUTRAL: the valence row has it. */
export const MOODS = [
  ["HAPPY", "Happy"],
  ["CALM", "Calm"],
  ["ENERGIZED", "Energized"],
  ["CONTENT", "Content"],
  ["GRATEFUL", "Grateful"],
  ["EXCITED", "Excited"],
  ["FATIGUED", "Tired"],
  ["STRESSED", "Stressed"],
  ["ANXIOUS", "Anxious"],
  ["IRRITATED", "Irritated"],
  ["SAD", "Sad"],
  ["OVERWHELMED", "Overwhelmed"],
  ["LONELY", "Lonely"],
] as const;
export type Mood = (typeof MOODS)[number][0];

/** How bad a headache was, asked when Headache is among the symptoms. */
export const SEVERITIES = [
  ["MILD", "Mild"],
  ["MODERATE", "Moderate"],
  ["SEVERE", "Severe"],
] as const;
export type Severity = (typeof SEVERITIES)[number][0];

/**
 * A short list from Google's symptom enum. `cycle` ones show on female profiles only.
 * Congestion, sore throat and allergies aren't in that enum, so Halo keeps its own keys for them.
 */
export const SYMPTOMS = [
  ["HEADACHE", "Headache", false],
  ["FATIGUE", "Fatigue", false],
  ["SICK", "Feeling sick", false],
  ["FEVER", "Fever", false],
  ["COUGH", "Cough", false],
  ["CONGESTION", "Congestion", false],
  ["SORE_THROAT", "Sore throat", false],
  ["ALLERGIES", "Allergies", false],
  ["NAUSEA", "Nausea", false],
  ["DIZZINESS", "Dizziness", false],
  ["BRAIN_FOG", "Brain fog", false],
  ["BACK_PAIN", "Back pain", false],
  ["JOINT_PAIN", "Joint pain", false],
  ["INSOMNIA", "Insomnia", false],
  ["HEARTBURN", "Heartburn", false],
  ["BLOATED", "Bloating", false],
  ["DIARRHEA", "Diarrhea", false],
  ["CONSTIPATION", "Constipation", false],
  ["CRAMPS", "Cramps", true],
  ["TENDER_BREASTS", "Tender breasts", true],
  ["PMS", "PMS", true],
  ["ACNE", "Acne", true],
  ["HOT_FLASHES", "Hot flashes", true],
] as const;
export type Symptom = (typeof SYMPTOMS)[number][0];
export const CYCLE_SYMPTOMS: ReadonlySet<string> = new Set(SYMPTOMS.filter((s) => s[2]).map((s) => s[0]));

/** Google records period flow nowhere but free-text notes, so Halo keeps it locally and writes it into `notes`. */
export const FLOWS = [
  ["SPOTTING", "Spotting"],
  ["LIGHT", "Light"],
  ["MEDIUM", "Medium"],
  ["HEAVY", "Heavy"],
] as const;
export type Flow = (typeof FLOWS)[number][0];

export const OVULATION_RESULTS = [
  ["NEGATIVE", "Negative"],
  ["POSITIVE", "Positive"],
  ["LUTEINIZING_HORMONE_SURGE", "LH surge"],
  ["ESTROGEN_SURGE", "Estrogen surge"],
  ["INDETERMINATE", "Unclear"],
] as const;
export type OvulationResult = (typeof OVULATION_RESULTS)[number][0];

const labelOf = (list: readonly (readonly [string, string, ...unknown[]])[], v: string) => list.find((x) => x[0] === v)?.[1] ?? v;

/**
 * What a logged entry's `data` holds, per type. Moods and symptoms keep Google's enum values, for Behaviour Insights later.
 * mobile: entries read from Health Connect (logged in Fitbit) use the same shapes, with two extras: a food log whose meal
 * Health Connect doesn't know has `meal: "UNKNOWN"`, and bleeding between periods is a one-day period with `spotting`.
 * Food logged in Halo may also carry its portion, fiber and how it was made (photo, description or typed; food.ts).
 */
export type LogData = {
  "hydration-log": { ml: number };
  "nutrition-log": FoodData;
  weight: { kg: number };
  "body-fat": { pct: number };
  "oxygen-saturation": { pct: number };
  moods: { moods: Mood[]; valence: Valence | null };
  /** `headache`: how bad, when HEADACHE is among them (entries from before it was asked, or from Fitbit, have none).
   *  `body`: tapped on the Body map, with `pain` how bad (its `symptoms` are empty). */
  symptoms: { symptoms: Symptom[]; headache?: Severity; body?: BodyPain; pain?: Severity };
  "menstrual-period": { start: string; end: string; flow: Flow | null; spotting?: true };
  "ovulation-test": { result: OvulationResult };
  medication: { name: string; dose?: string };
};

/** One line for the recent-log list; water and weight in `units` (stored in ml and kg). */
/** A spot tapped on the Body map: the page's own id for it, its name, where it is (or, on the head, which part). */
export type BodyPain = { mark: string; region: string; p?: [number, number, number]; head?: true; where?: string | null; layer?: string; note?: string };

export function describeEntry(type: LogType, data: unknown, units: Units = METRIC): { title: string; detail: string; onMap?: true } {
  // The web's toLocaleString("en-US"): grouped whole numbers.
  const n = (v: number) => FORMATS.grouped(v);
  switch (type) {
    case "hydration-log":
      return { title: "Water", detail: units.fluid === "ml" ? `${n((data as LogData[typeof type]).ml)} ml` : fluidText((data as LogData[typeof type]).ml, units) };
    case "nutrition-log": {
      const f = data as LogData[typeof type];
      const macros = [f.protein != null && `${f.protein} g protein`, f.carbs != null && `${f.carbs} g carbs`, f.fat != null && `${f.fat} g fat`];
      const meal = MEALS.find((m) => m[0] === f.meal)?.[1] ?? "Food";
      const detail = [`${n(f.kcal)} kcal`, ...macros].filter(Boolean).join(", ");
      return { title: f.name ?? meal, detail: f.portion ? `${f.portion} · ${detail}` : detail };
    }
    case "weight":
      return { title: "Weight", detail: units.weight === "kg" ? `${(data as LogData[typeof type]).kg} kg` : weightText((data as LogData[typeof type]).kg, units) };
    case "body-fat":
      return { title: "Body fat", detail: `${(data as LogData[typeof type]).pct}%` };
    case "oxygen-saturation":
      return { title: "Blood oxygen", detail: `${(data as LogData[typeof type]).pct}%` };
    case "moods": {
      const m = data as LogData[typeof type];
      return { title: "Mood", detail: [m.valence && labelOf(VALENCES, m.valence), ...m.moods.map((x) => labelOf(MOODS, x))].filter(Boolean).join(", ") };
    }
    case "symptoms":
    {
      const s = data as LogData[typeof type];
      if (s.body) return { title: s.body.region, detail: `${labelOf(SEVERITIES, s.pain ?? "MODERATE")} · ${s.body.note || "Body map"}`, onMap: true };
      const name = (x: string) => (x === "HEADACHE" && s.headache ? `${labelOf(SEVERITIES, s.headache)} headache` : labelOf(SYMPTOMS, x));
      return { title: "Symptoms", detail: s.symptoms.map(name).join(", ") };
    }
    case "menstrual-period": {
      const p = data as LogData[typeof type];
      if (p.spotting) return { title: "Spotting", detail: "between periods" };
      const days = Math.round((Date.parse(p.end) - Date.parse(p.start)) / 86_400_000) + 1;
      return { title: "Period", detail: [`${days} ${days === 1 ? "day" : "days"}`, p.flow && `${labelOf(FLOWS, p.flow).toLowerCase()} flow`].filter(Boolean).join(", ") };
    }
    case "ovulation-test":
      return { title: "Ovulation test", detail: labelOf(OVULATION_RESULTS, (data as LogData[typeof type]).result) };
    case "medication": {
      const m = data as LogData[typeof type];
      return { title: m.name, detail: m.dose ?? "Taken" };
    }
  }
}

// server/log.ts

/** `demo`: kept in Halo only. `reconnect`: the grant lacks this type's write scope (or was revoked). */
export type LogAccess = "demo" | "ok" | "reconnect" | "not_connected";

/** mobile: nothing is written to Health Connect, so every type is kept in Halo ("demo"), whatever the data source. */
export function logAccess(): Record<LogType, LogAccess> {
  return Object.fromEntries(LOG_TYPES.map((t) => [t, "demo"])) as Record<LogType, LogAccess>;
}

export type NewEntry = { type: LogType; ts: number; data: unknown };

/** A v4-shaped random id (the web's randomUUID; Hermes has no crypto.randomUUID). */
export function newId(): string {
  const h = (n: number) => Array.from({ length: n }, () => ((Math.random() * 16) | 0).toString(16)).join("");
  return `${h(8)}-${h(4)}-4${h(3)}-${(8 + ((Math.random() * 4) | 0)).toString(16)}${h(3)}-${h(12)}`;
}

/** Stores each entry, in order, with its local day (the web's saveEntries with no writer, as in demo mode). */
export async function saveEntries(store: Store, entries: NewEntry[], o: { tz: string; now: number }): Promise<{ ok: true }> {
  const rows: LoggedEntryRow[] = entries.map((e) => ({ id: newId(), type: e.type, ts: e.ts, day: localDay(e.ts, o.tz), data: e.data, createdAt: o.now, source: "pulse" }));
  await store.addLoggedEntries(rows);
  return { ok: true };
}

/** Deletes an entry. Unknown ids count as deleted. */
export async function deleteEntry(store: Store, id: string): Promise<{ ok: true; type?: LogType }> {
  const row = await store.deleteLoggedEntry(id);
  return row ? { ok: true, type: row.type as LogType } : { ok: true };
}

/** Entries logged at or after `fromTs`, newest first: Halo's own and those read from Health Connect (logged in Fitbit). */
export async function recentEntries(store: Store, fromTs: number, limit = 50, units: Units = METRIC): Promise<LoggedEntry[]> {
  const rows = await store.loggedEntries(fromTs, limit);
  return rows.map((r) => ({
    id: r.id,
    type: r.type as LogType,
    ts: r.ts,
    day: r.day,
    ...describeEntry(r.type as LogType, r.data, units),
    atGoogle: false,
    source: r.source,
  }));
}

/**
 * Water drunk on `day`: the source's daily roll-up (`daily_values` water, the sync's sum of Health Connect's hydration
 * records, Fitbit's included) plus what was logged in Halo that day. mobile: Halo's entries never reach Health
 * Connect, so the roll-up can never hold them and each is counted once (the web adds only what was logged after the
 * last hydration sync); the Fitbit entries the sync mirrors into the log are already in the roll-up, so they are not
 * added again.
 */
export async function waterOn(store: Store, day: string, tz: string): Promise<number> {
  const [values, logged] = await Promise.all([store.dailyValues({ from: day, to: day }), store.loggedEntries(localMidnight(day, tz), 10_000, localMidnight(day, tz) + 2 * 86_400)]);
  const synced = values.find((v) => v.key === "water")?.value ?? 0;
  const pending = logged
    .filter((e) => e.type === "hydration-log" && e.day === day && e.source === "pulse")
    .reduce((a, e) => a + Number((e.data as LogData["hydration-log"]).ml ?? 0), 0);
  return Number(synced) + pending;
}

export const isReadable = (t: LogType) => READABLE.has(t);

// queries/log.ts

export type LogVM = {
  /** Cycle kinds are absent on a male profile. */
  kinds: LogKind[];
  /** Per sheet: the worst access of the types it writes (weight needs weight and body fat). */
  access: Record<LogKind, LogAccess>;
  /** The selected day's water in ml (today's by default), synced roll-up plus what Halo logged since that sync (the Log
   * converts it for display). */
  waterToday: number;
  /** The selected day's calories and protein eaten, counted as the nutrition metrics count them (food.ts); null when none
   * logged. */
  foodToday: { kcal: number | null; protein: number | null };
  /** The last 14 days, newest first. */
  recent: LoggedEntry[];
  /** The selected day's entries, in the order they happened (the Journal's timeline). */
  dayEntries: LoggedEntry[];
  today: string;
  timeZone: string;
  /** Demo mode: entries stay in Halo. */
  demo: boolean;
  /** Medicines logged before (their behaviours, unless hidden), for the Medicine sheet's quick picks. */
  medicines: string[];
};

const RANK: Record<LogAccess, number> = { ok: 0, demo: 0, reconnect: 1, not_connected: 2 };

/** `demo`: the app runs on the demo person's generated data (the QueryCtx doesn't carry the source). */
export async function getLog(ctx: QueryCtx, opts: { demo?: boolean; day?: string } = {}): Promise<LogVM> {
  const today = todayOf(ctx);
  const day = opts.day ?? today;
  const units = unitsOf(ctx);
  // After midnight, before waking, Today is still the day before (src/lib/wakeDay.ts), but entries file under the clock's
  // day. Today's tiles and list take those in too, so a late drink doesn't vanish until morning.
  const civil = localDay(ctx.now, ctx.timeZone);
  const todays = civil > today ? [today, civil] : [today];
  // A past day's tiles and list are that day's alone.
  const days = day === today ? todays : [day];
  const [water, foods, recent, tags] = await Promise.all([
    Promise.all(days.map((t) => waterOn(ctx.store, t, ctx.timeZone))),
    Promise.all(days.map((t) => nutritionOn(ctx.store, t, ctx.timeZone))),
    recentEntries(ctx.store, localMidnight(addDays(today, -13), ctx.timeZone), 200, units),
    ctx.store.journalTags(),
  ]);
  const byType = logAccess();
  const kinds = LOG_KINDS.filter((k) => ctx.profile.sex === "female" || !isCycleKind(k));
  const access = Object.fromEntries(
    LOG_KINDS.map((k) => [k, KIND_TYPES[k].map((t) => byType[t]).reduce((a, b) => (RANK[b] > RANK[a] ? b : a))]),
  ) as Record<LogKind, LogAccess>;
  return {
    kinds,
    access,
    waterToday: water.reduce((a, b) => a + b, 0),
    foodToday: { kcal: sumOrNull(foods.map((f) => f.kcal)), protein: sumOrNull(foods.map((f) => f.protein)) },
    // A male profile never sees cycle entries, even ones logged before the profile changed.
    recent: recent.filter((e) => ctx.profile.sex === "female" || (e.type !== "menstrual-period" && e.type !== "ovulation-test")),
    today,
    dayEntries: (await Promise.all(days.map((t) => dayEntries(ctx.store, t, ctx.timeZone, units)))).flat().filter((e) => ctx.profile.sex === "female" || (e.type !== "menstrual-period" && e.type !== "ovulation-test")),
    timeZone: ctx.timeZone,
    demo: !!opts.demo,
    medicines: tags.filter((t) => isMedicineTag(t.tag) && !t.hidden).map((t) => t.label),
  };
}

/** The sum of what's there; null when nothing is. */
const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null);

/** One day's entries, oldest first: its own window, however far back. */
async function dayEntries(store: Store, day: string, tz: string, units: Units): Promise<LoggedEntry[]> {
  const rows = await store.loggedEntries(localMidnight(day, tz) - 3600, 2000, localMidnight(addDays(day, 1), tz) + 3600);
  return rows
    .filter((r) => r.day === day)
    .sort((a, b) => a.ts - b.ts)
    .map((r) => ({ id: r.id, type: r.type as LogType, ts: r.ts, day: r.day, ...describeEntry(r.type as LogType, r.data, units), atGoogle: false, source: r.source }));
}

/** A logged dose, for the check-in's medicine rows and the dose editor. */
export type Dose = { id: string; ts: number; name: string; dose: string; tag: string; fromFitbit: boolean };

/** The doses logged on `day` (oldest first). */
export async function dosesOn(store: Store, day: string, timeZone: string): Promise<Dose[]> {
  const rows = await store.loggedEntries(localMidnight(day, timeZone) - 3600, 5000, localMidnight(day, timeZone) + 2 * 86_400);
  return rows
    .filter((e) => e.type === "medication" && e.day === day)
    .map((e) => {
      const d = (e.data ?? {}) as { name?: unknown; dose?: unknown };
      const name = String(d.name ?? "");
      return { id: e.id, ts: e.ts, name, dose: typeof d.dose === "string" ? d.dose : "", tag: medicineTag(name), fromFitbit: e.source === "health_connect" };
    })
    .sort((a, b) => a.ts - b.ts);
}
