// Strain `/strain` (spec §7.3). Ported from Halo's src/server/queries/strain.ts.
import { sickSpell } from "./sick";
import { ZONE_NAMES } from "@/core/scoring/zones";
import { addDays } from "@/lib/time";
import { type ExtraKey, extraMetric, metricHref } from "./_lib";
import {
  activityItem,
  AVG_BY_NOW,
  activityKind,
  type DayRow,
  dayStartOf,
  exercisesBetween,
  finite,
  hrReason,
  loadDays,
  loadSeries,
  maxHrOf,
  maybe,
  minutePoints,
  ms,
  fromReason,
  daySpansOf,
  none,
  ok,
  priorStatsByNow,
  type QueryCtx,
  shareByNow,
  DAY_FRACTION,
  strainMetric,
  todayOf,
  toStrain,
  type ExerciseRow,
  trendPoints,
} from "./common";
import type { HrChart, KeyStat, Metric, SplitPoint, StrainVM, ZoneRow } from "./types";
import { localizeStat, unitsOf } from "./units";

/** The activity roll-ups the Strain summary shows after Steps (spec §11 EX1). */
export const STRAIN_EXTRAS = ["distance", "floors", "active_minutes", "azm", "active_calories"] as const satisfies readonly ExtraKey[];

const isStrength = (e: ExerciseRow) => activityKind(e.type) === "strength";

/** Strain `/strain` for `day` (spec §7.3). */
export async function getStrain(day: string, ctx: QueryCtx): Promise<StrainVM> {
  const today = todayOf(ctx);
  const isToday = day === today;
  const [rows, exs, hrSeries] = await Promise.all([
    loadDays(ctx, addDays(day, -181), day),
    exercisesBetween(ctx, addDays(day, -59), day),
    loadSeries(ctx, day, "hr"),
  ]);
  const row = rows.get(day);
  const sick = isToday ? await sickSpell(ctx, day) : null;
  const strain = strainMetric(row);
  const t = row?.strainTarget;
  const target: StrainVM["target"] =
    !t
      ? none(isToday ? "awaiting_sleep_sync" : "band_not_worn")
      : t.reason !== null
        ? fromReason(t.reason, isToday, t.nightsLeft)
        : ok({ low: t.low, high: t.high, estimate: t.coldStart, acwrRule: t.acwrRule });

  const strengthMin = (d: string) => exs.filter((e) => e.day === d && isStrength(e)).reduce((a, e) => a + (e.endTs - e.startTs) / 60, 0);
  // Time in zones from..to-1 (0-based), the same zones as the zone chart and Halo Age.
  const zoneMin = (r: DayRow | undefined, from: number, to: number) =>
    r?.s1 && r.s1.hrCount > 0 ? r.s1.zoneSeconds.slice(from, to).reduce((a, b) => a + b, 0) / 60 : null;
  const reason = hrReason(row?.s1 ?? null);
  // Today is a running total, so it is measured against what each of the last 30 days had reached by this time of day,
  // not their whole-day totals (148 steps at 8 a.m. is not "15,099 below average").
  const share = isToday ? await shareByNow(ctx, day) : null;
  const rest = isToday ? usualRest(rows, day, exs, share) : null;
  const stat = (key: string, label: string, pick: (d: string) => number | null, unit: string | undefined, why = reason, running = false): KeyStat => {
    const prior = priorStatsByNow(rows, day, (r) => pick(r.day), running ? share : null, key);
    return { key, label, metric: maybe(pick(day), why), ...(unit && { unit }), average: prior.mean, ...(prior.scaled && { averageLabel: AVG_BY_NOW }), ...(prior.sd !== undefined && { sd: prior.sd }), direction: "up" };
  };
  // The source's roll-ups beside Steps: a missing one is the band left off, or a day the account has none.
  const extra = (key: ExtraKey): KeyStat => {
    const m = extraMetric(key);
    const why = (row?.s1?.hrCount ?? 0) > 0 ? "no_data" : "band_not_worn";
    return { ...stat(key, m.label, (d) => rows.get(d)?.extra[key] ?? null, m.unit, why, true), format: m.format, direction: m.direction, href: metricHref(key) };
  };
  const worn = (d: string) => (rows.get(d)?.s1?.hrCount ?? 0) > 0;
  const summary: KeyStat[] = [
    // Each row leads to its own detail: the zones to the page's "Time in zones" (`#zones`), strength to its workouts.
    // Running totals like Steps below: today's minutes so far against what earlier days had reached by this time.
    { ...stat("zones13", "Heart rate zones 1–3", (d) => zoneMin(rows.get(d), 0, 3), "min", undefined, true), href: "#zones" },
    { ...stat("zones45", "Heart rate zones 4–5", (d) => zoneMin(rows.get(d), 3, 5), "min", undefined, true), href: "#zones" },
    { ...stat("strength", "Strength activity time", (d) => (worn(d) ? strengthMin(d) : null), "min", undefined, true), href: "/activities?kind=strength" },
    { ...stat("steps", "Steps", (d) => rows.get(d)?.metrics?.steps ?? null, undefined, reason, true), href: metricHref("steps") },
    ...STRAIN_EXTRAS.map(extra),
  ];

  // Today's Strain, calories and workouts are running totals: drawn faded, like a provisional score.
  const soFar = (r: DayRow) => isToday && r.day === day;
  const pts = trendPoints(rows, day, (r) => (finite(r.s1?.effort) ? toStrain(r.s1.effort) : null), undefined, soFar);
  const workoutMin = new Map<string, number>();
  const workoutKcal = new Map<string, number>();
  for (const e of exs) {
    workoutMin.set(e.day, (workoutMin.get(e.day) ?? 0) + (e.endTs - e.startTs) / 60);
    if (finite(e.calories)) workoutKcal.set(e.day, (workoutKcal.get(e.day) ?? 0) + e.calories);
  }

  return {
    day,
    isToday,
    strain,
    soFar: isToday,
    target,
    // Distance in km or miles (Settings › Units).
    summary: summary.map((s) => localizeStat(s, unitsOf(ctx))),
    coach: coach(strain, target.value, row, !!sick, !isToday, rest),
    coachTitle: coachTitle(strain, target.value, row, !!sick, !isToday, rest),
    hr: hrChartOf(ctx, row, day, isToday, hrSeries, exs.filter((e) => e.day === day)),
    zones: zoneRows(row),
    maxHr: row?.s1?.maxHr ?? maxHrOf(ctx),
    zoneNote: zoneNote(row, ctx),
    activities: exs.filter((e) => e.day === day).map((e) => activityItem(e, row)).sort((a, b) => b.start - a.start),
    trend: { points: pts, target: target.value ? [target.value.low, target.value.high] : null },
    calories: calorieSplit(rows, day, soFar, 30, workoutKcal),
    workouts: { points: trendPoints(rows, day, (r) => workoutMin.get(r.day) ?? 0, 60, soFar) },
  };
}

/**
 * The day's total calories split three ways (Onvy's breakdown): resting (the body's base burn), everyday movement, and
 * workouts. Active is `active_calories`, capped at the total so resting never goes below 0; the source has no daily
 * basal roll-up, so resting is the remainder. Workouts are the active calories inside the day's recorded sessions
 * (`workoutKcal`), capped at active; everyday is the rest of active. A day with a total but no active value keeps its
 * total and `parts: null` (no breakdown), never a guessed split.
 */
export function calorieSplit(rows: Map<string, DayRow>, day: string, provisional?: (r: DayRow) => boolean, n = 30, workoutKcal: ReadonlyMap<string, number> = new Map()): SplitPoint[] {
  return trendPoints(rows, day, (r) => r.metrics?.calories, n, provisional).map((p) => {
    const active = rows.get(p.day)?.extra.active_calories;
    if (p.value === null || !finite(active)) return { ...p, parts: null };
    const a = Math.min(Math.max(0, active), p.value);
    const w = Math.min(Math.max(0, workoutKcal.get(p.day) ?? 0), a);
    return { ...p, parts: { resting: p.value - a, everyday: a - w, workouts: w } };
  });
}

const fmt1 = (x: number) => x.toFixed(1);
/**
 * Strain and its target compared as shown, to one decimal: 10.34 against a target up to 10.26 reads "10.3, target
 * 8.2–10.3", which is inside it, not past it.
 */
const r1 = (x: number) => Math.round(x * 10) / 10;
/** Within this much of a target's edge, a day is "just over" or "just under", not past it or short of it. */
const NEAR = 0.5;
const asShown = (strain: Metric<number>, t: { low: number; high: number }) => ({ strain: { ...strain, value: strain.value == null ? strain.value : r1(strain.value) }, target: { low: r1(t.low), high: r1(t.high) } });

/**
 * The Strain a usual rest of today still adds: over the last 30 days the band was worn, each day's whole-day Strain
 * times the share of its steps that came after this time of day (`share`, shareByNow), the median of those. Strain is
 * linear in effort, so today's Strain plus this is where an ordinary rest of the day ends. Every worn day counts: Fitbit
 * records most walks as workouts, so leaving out workout days left almost none and the advice fell back to ignoring
 * the time of day; the median keeps a weekly game from setting the usual. `_exs` is kept for the callers. Null with
 * fewer than 5 days.
 */
export function usualRest(rows: ReadonlyMap<string, DayRow>, day: string, _exs: readonly { day: string }[], share: ReadonlyMap<string, number> | null): number | null {
  if (!share) return null;
  const fallback = DAY_FRACTION.get(share);
  const rest: number[] = [];
  for (let k = 1; k <= 30; k++) {
    const d = addDays(day, -k);
    const effort = rows.get(d)?.s1?.effort;
    if (!finite(effort) || (rows.get(d)?.s1?.hrCount ?? 0) === 0) continue;
    const done = share.get(d) ?? fallback;
    if (done === undefined) continue;
    rest.push(toStrain(effort) * Math.max(0, 1 - done));
  }
  if (rest.length < 5) return null;
  rest.sort((a, b) => a - b);
  const m = rest.length >> 1;
  return rest.length % 2 ? rest[m] : (rest[m - 1] + rest[m]) / 2;
}

/** A Strain range in words, by the bands "How Strain works" names: 8.2 to 10.3 is "light-to-moderate". */
export function bandRange(low: number, high: number): string {
  const word = (v: number) => {
    const s = Math.round(v * 10) / 10;
    return s >= 18 ? "all-out" : s >= 14 ? "strenuous" : s >= 10 ? "moderate" : "light";
  };
  const [a, b] = [word(low), word(high)];
  return a === b ? a : `${a}-to-${b}`;
}

/** "8.2–10.3", beside the words, for anyone who wants the number. */
const span = (t: { low: number; high: number }) => `${fmt1(t.low)}–${fmt1(t.high)}`;

/**
 * Where today is heading against its target, the shared core of the Strain card and the outlook: `end` is today's
 * Strain plus a usual rest of the day (usualRest), or today's Strain alone without enough history.
 */
type Heading = "past" | "inside-over" | "inside" | "under-over" | "under-reaches" | "under-short";
function heading(v: number, t: { low: number; high: number }, rest: number | null): Heading {
  const end = rest === null ? v : v + rest;
  if (v > t.high) return "past";
  if (v >= t.low) return end > t.high ? "inside-over" : "inside";
  if (rest !== null && end > t.high) return "under-over";
  if (rest !== null && end >= t.low) return "under-reaches";
  return "under-short";
}

/** Minutes of brisk activity to close a gap: about 8 a Strain point near the target; a rough guide, not a model. */
const minutesFor = (gap: number) => Math.max(10, Math.round((gap * 8) / 5) * 5);

/** The Strain Coach card's title, the same on Today and Activity. While unwell (sick.ts) it says rest. */
export function coachTitle(raw: Metric<number>, t: { low: number; high: number } | null, row: DayRow | undefined, sick = false, past = false, rest: number | null = null): string | null {
  if (raw.value == null || !t) return null;
  const { strain, target } = asShown(raw, t);
  if (strain.value == null) return null;
  const v = strain.value;
  // A day that is over gets where it ended, not advice for the rest of it.
  if (past) return v > target.high + NEAR ? "Above your target" : v < target.low - NEAR ? "Below your target" : "Right on target";
  if (sick) return "Rest while you’re unwell";
  const red = row?.recovery?.value != null && row.recovery.value < 34;
  const h = heading(v, target, rest);
  if (h === "past") return v <= target.high + NEAR ? "Right on target" : "You’ve done enough today";
  if (red || h === "under-over" || h === "inside-over") return "Take it easy today";
  if (h === "under-reaches") return "On track today";
  if (h === "under-short") return "Room for more today";
  return "Right on target";
}

/**
 * Strain Coach copy (spec §7.3), in plain words: the kind of day today calls for (light, moderate...), where a typical
 * day would take you, and what to do about it; the target's numbers in brackets for anyone who wants them. A past day
 * (`past`) is told in the past tense.
 */
export function coach(raw: Metric<number>, t: { low: number; high: number } | null, row: DayRow | undefined, sick = false, past = false, rest: number | null = null): string | null {
  if (raw.value == null || !t) return null;
  const { strain, target } = asShown(raw, t);
  if (strain.value == null) return null;
  const v = strain.value;
  const kind = `${bandRange(target.low, target.high)} day (${span(target)})`;
  if (past) {
    const where = v > target.high + NEAR ? "went past it" : v > target.high ? "finished just over it" : v >= target.low ? "landed in it" : v >= target.low - NEAR ? "finished just under it" : "finished under it";
    const tired = row?.recovery?.value != null && row.recovery.value < 34 ? "Your body needed rest that day. " : "";
    return `${tired}That day called for a ${kind}, and you ${where} at ${fmt1(v)}.`;
  }
  if (sick)
    return v > target.low
      ? "You’re unwell and already past a light day. Rest from here and get to sleep early."
      : "Rest helps you get over this sooner. Keep today easy, a short walk at most, and skip hard training until you feel better.";
  const h = heading(v, target, rest);
  if (h === "past")
    return v <= target.high + NEAR ? "You’re just over today’s target, which is about where you aimed. An easy evening and your usual bedtime will do." : "You’ve gone past today’s target. Get to bed early tonight to recover.";
  if (row?.recovery?.value != null && row.recovery.value < 34) {
    if (h === "inside" || h === "inside-over") return "Your body needs rest today, and you’ve already done enough. Take it easy from here.";
    return `Your body needs rest today. Keep it to a ${kind} at most.`;
  }
  switch (h) {
    case "under-over":
      return `Today calls for a ${kind}. A typical day would take you past that, so take it easy and let your body recover.`;
    case "under-reaches":
      return `Today calls for a ${kind}. A typical day gets you there on its own, so there’s no need for a workout.`;
    case "under-short": {
      const gap = target.low - (rest === null ? v : v + rest);
      return rest === null
        ? `Today calls for a ${kind}. About ${minutesFor(gap)} minutes of brisk activity would get you there.`
        : `Today calls for a ${kind}. A typical day falls a little short, so add about ${minutesFor(gap)} minutes of brisk activity.`;
    }
    case "inside-over":
      return `You’ve reached today’s ${kind}. A typical rest of the day would push you past it, so ease off from here.`;
    default:
      return `You’ve reached today’s ${kind}. More effort from here costs more recovery than it’s worth.`;
  }
}

/** The outlook's one line on Strain, in the same plain words as the Strain card. */
export function outlookStrainLine(v: number | null, t: { low: number; high: number }, band: "green" | "yellow" | "red", rest: number | null, bedtime: string | null): string {
  if (v !== null) v = r1(v);
  t = { low: r1(t.low), high: r1(t.high) };
  const kind = `${bandRange(t.low, t.high)} day (${span(t)})`;
  if (band === "red") return `Keep today light${bedtime ? ` and be asleep by ${bedtime}` : ""}.`;
  if (v === null) return band === "green" ? `A good day for a harder session: today calls for a ${kind}.` : `Today calls for a ${kind}.`;
  const h = heading(v, t, rest);
  if (h === "past") return "You’ve already gone past today’s target, so ease off from here.";
  if (h === "inside" || h === "inside-over") return `You’ve already reached today’s ${kind}${h === "inside-over" ? ", so ease off from here" : ""}.`;
  if (h === "under-over") return `Today calls for a ${kind}, and a typical day would take you past that, so take it easy.`;
  if (h === "under-reaches") return `Today calls for a ${kind}, and a typical day gets you there, so there’s no need for a workout.`;
  return band === "green" ? `A good day for a harder session: today calls for a ${kind}.` : `Today calls for a ${kind}.`;
}

/**
 * The zones as whole bpm. A reading counts in a zone from its lower edge up (zones.ts: bpm >= lower), and heart rate is
 * whole beats, so a zone's first bpm is its edge rounded UP: a Zone 2 from 132.2 starts at 133, as 132 counts in Zone 1.
 */
export const zoneBounds = (lower: number[]): ZoneRow[] =>
  lower.map((min, i) => ({ zone: i + 1, label: ZONE_NAMES[i], min: Math.ceil(min), max: i < lower.length - 1 ? Math.ceil(lower[i + 1]) - 1 : null, seconds: 0 }));

/** How the day's zones are set, under the zone rows. */
export const zoneNote = (row: DayRow | undefined, ctx: QueryCtx) => {
  const max = row?.s1?.maxHr ?? maxHrOf(ctx);
  const rest = row?.s1?.restingHr;
  // Without a resting heart rate for the day there is no "resting 0" to print.
  return rest != null && Number.isFinite(rest) && rest > 0 ? `Zones run from your resting heart rate, ${Math.round(rest)} bpm, to your max, ${max} bpm.` : `Zones run up to your max heart rate, ${max} bpm.`;
};

export function zoneRows(row: DayRow | undefined, seconds = row?.s1?.zoneSeconds, below = row?.s1?.zoneBelowSeconds): Metric<ZoneRow[]> {
  const s1 = row?.s1;
  if (!s1 || s1.hrCount === 0 || !seconds) return none(hrReason(s1 ?? null));
  const rows = zoneBounds(s1.zoneLower).map((z, i) => ({ ...z, seconds: Math.round(seconds[i]) }));
  // Zone 0: time under Zone 1, from the Zone 1 floor. Days stored before it was kept have no such row.
  if (below != null) rows.push({ zone: 0, label: "Zone 0", min: 0, max: rows[0].min - 1, seconds: Math.round(below) });
  return ok(rows);
}

/** Intraday HR for the day, or for [from, to) unix seconds (an activity window). */
export async function hrChart(ctx: QueryCtx, row: DayRow | undefined, day: string, isToday: boolean, from?: number, to?: number): Promise<Metric<HrChart>> {
  if (!row?.s1 || row.s1.hrCount === 0) return none("band_not_worn");
  const [series, exs] = await Promise.all([loadSeries(ctx, day, "hr"), exercisesBetween(ctx, day, day)]);
  return hrChartOf(ctx, row, day, isToday, series, exs, from, to);
}

/** hrChart() with the day's "hr" series and exercises already loaded. */
export function hrChartOf(
  ctx: QueryCtx,
  row: DayRow | undefined,
  day: string,
  isToday: boolean,
  series: (number | null)[] | null,
  dayExs: ExerciseRow[],
  from?: number,
  to?: number,
): Metric<HrChart> {
  const s1 = row?.s1;
  if (!s1 || s1.hrCount === 0) return none("band_not_worn");
  const start = dayStartOf(ctx, day);
  const fromM = from == null ? 0 : Math.floor((from - start) / 60);
  const toM = to == null ? Infinity : Math.ceil((to - start) / 60);
  const points = minutePoints(series, start, from == null ? 2 : 1, fromM, toM);
  if (!points.some((p) => finite(p.v))) return none("insufficient_hr_data");
  const spans = daySpansOf(row, start, dayExs);
  return ok({
    points,
    zones: zoneBounds(s1.zoneLower),
    // An activity window marks only its workouts, not sleep or a neighbouring session caught in the padding.
    spans: from == null ? spans : spans.filter((x) => x.kind === "workout" && x.end > ms(from) && x.start < ms(to!)),
    now: isToday && from == null && s1.lastHrTs != null ? ms(s1.lastHrTs) : null,
  });
}
