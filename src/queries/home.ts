// Home `/` (spec §7.1). Ported from Halo's src/server/queries/home.ts.
import { clock } from "@/lib/format";
import { addDays, localDay, localMinutes } from "@/lib/time";
import { energyBand } from "@/core/algorithms/energyBank";
import { isVitalConcern } from "@/core/algorithms/healthMonitor";
import {
  BODY_METRICS,
  DASHBOARD_DEFAULT,
  DASHBOARD_LABEL,
  DASHBOARD_METRICS,
  type DashboardKey,
  EXTRA_METRICS,
  type ExtraKey,
  type ExtraMetric,
  isDashboardKey,
  metricHref,
  PHONE_DEFAULT,
  PHONE_STATS,
  stressLevel,
} from "./_lib";
import { insightOf as recoveryInsight } from "./recovery";
import { incompleteNight, insightOf as sleepInsight } from "./sleep";
import { coach, coachTitle, usualRest } from "./strain";
import {
  type DayRow,
  hrReason,
  loadDays,
  loadSeries,
  maybe,
  minutePoints,
  ms,
  none,
  nightNeedMin,
  nightReason,
  ok,
  planVM,
  priorStatsByNow,
  RUNNING_TOTALS,
  shareByNow,
  AVG_BY_NOW,
  type QueryCtx,
  recoveryMetric,
  sleepMetric,
  strainMetric,
  stressNow,
  exercisesBetween,
  timelineOf,
  todayOf,
  vitalReason,
  dayStartOf,
  finite,
  recoveryBand,
  toStrain,
} from "./common";
import type { CardStatKey, DayState, EnergyBankVM, HomeVM, KeyStat, Metric, SleepPlanVM, StateKey, TimelineItem, VitalKey } from "./types";
import { outlookText } from "./outlook";
import { sickSpell, symptomList } from "./sick";
import { conversionFor, mapFinite, METRIC, shown, type Units } from "@/lib/units";
import { shownPick, unitsOf } from "./units";

export const VITAL_LABEL: Record<VitalKey, string> = {
  resp: "Respiratory rate",
  spo2: "Blood oxygen",
  restingHr: "Resting heart rate",
  hrv: "Heart rate variability",
  skinTempDev: "Skin temperature",
};

/** The stats Home's own cards read, whatever My Dashboard shows (HomeVM.cardStats). */
const CARD_STATS: CardStatKey[] = ["hrv", "rhr", "resp", "steps", "calories"];

export type HomeOptions = {
  /**
   * My Dashboard's chosen metrics in order (the web keeps them in `dashboard_metrics`; the mobile app keeps them in
   * its own settings and passes them here). Unknown keys are skipped; none means the default list.
   */
  dashboardKeys?: readonly string[];
};

/** Home `/` for `day` (spec §7.1). */
export async function getHome(day: string, ctx: QueryCtx, opts: HomeOptions = {}): Promise<HomeVM> {
  const today = todayOf(ctx);
  const isToday = day === today;
  const stripStart = day < addDays(today, -29) ? day : addDays(today, -29);
  const [rows, exs, defaults, weeklyTeaser, journal, ebSeries] = await Promise.all([
    loadDays(ctx, addDays(stripStart, -30), today),
    exercisesBetween(ctx, day, day),
    dashboardDefault(ctx),
    latestReport(ctx, "week"),
    journalWeek(ctx, day),
    loadSeries(ctx, day, "energy_bank"),
  ]);
  const keys = dashboardKeys(opts.dashboardKeys, defaults);
  const row = rows.get(day);
  const units = unitsOf(ctx);

  const recovery = recoveryMetric(row, isToday);
  const sleep = sleepMetric(row, isToday);
  const strain = strainMetric(row);
  const target = row?.strainTarget?.reason === null ? ([row.strainTarget.low, row.strainTarget.high] as [number, number]) : null;
  const firstReason = [recovery, sleep, strain].find((m) => m.value == null);

  const byNow = isToday ? await shareByNow(ctx, day) : null;
  // Where a usual rest of today ends, for the Strain coach (strain.ts usualRest).
  const rest = isToday ? usualRest(rows, day, [], byNow) : null;
  const sick = isToday ? await sickSpell(ctx, day) : null;
  const timeline = timelineOf(row, day, exs);
  const tonight = planVM(ctx, row, isToday);
  const strip: HomeVM["strip"] = [];
  for (let d = stripStart; d <= today; d = addDays(d, 1)) strip.push({ day: d, recovery: rows.get(d)?.recovery?.value ?? null });

  return {
    day,
    today,
    isToday,
    strip,
    dials: {
      sleep,
      recovery,
      strain,
      strainTarget: target,
      soFar: isToday,
      reason: firstReason ? { reason: firstReason.reason!, ...(firstReason.nightsLeft !== undefined && { nightsLeft: firstReason.nightsLeft }) } : null,
    },
    // Unwell and saying so: Today says that instead of guessing at it from the vitals.
    sick: sick
      ? {
          since: sinceText(sick.since, day),
          symptoms: symptomList(sick),
          // What it is from, newest first, so a symptom that looks wrong can be found and deleted in the Journal.
          logs: sick.logs.slice(0, 12).map((l) => ({ when: logWhen(l.day, l.ts, ctx.timeZone), what: l.symptoms.length ? l.symptoms.join(", ") : "Illness (check-in)" })),
        }
      : null,
    monitorAlert: sick ? null : monitorAlert(row),
    monitor: monitorSummary(row, isToday),
    stress: stressNow(row, isToday),
    state: await stateOf(ctx, row, day, isToday),
    activities: { title: isToday ? "Today’s activities" : "Activities", items: timeline },
    energyBank: energyBankVM(ctx, row, day, isToday, ebSeries),
    tonight,
    keyStats: keyStats(rows, day, isToday, keys, units, byNow),
    cardStats: Object.fromEntries(keyStats(rows, day, isToday, CARD_STATS, units, byNow).map((s) => [s.key, s])) as HomeVM["cardStats"],
    dashboard: { defaults, empty: emptyKeys(rows, day, isToday) },
    phone: phoneDay(rows, day, isToday, units, byNow),
    weeklyTeaser,
    outlook: outlookOf(ctx, row, { recovery, strain, target }, isToday, { timeline, tonight, incomplete: !!incompleteNight(rows, day, todayOf(ctx), localMinutes(ctx.now, ctx.timeZone)), sick: !!sick, rest }),
    insights: isToday ? insightsOf(ctx, rows, row, day, { strain, target }, !!sick, rest) : [],
    journalWeek: journal,
    strainRecovery: Array.from({ length: 7 }, (_, k) => {
      const d = addDays(day, k - 6);
      const r = rows.get(d);
      const e = r?.s1?.effort;
      const rec = r?.recovery?.value;
      // Today has no Strain score until effort accrues: a 0.0 would plot as a dive to the floor, so it is a gap (SYM4).
      const scored = finite(e) && (d !== today || e > 0);
      return { day: d, strain: scored ? toStrain(e) : null, recovery: finite(rec) ? rec : null };
    }),
  };
}

/** "Sat Nov 15, 09:12", or the day alone for a check-in answer. */
function logWhen(day: string, ts: number | null, tz: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const date = `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].at(d.getUTCDay())} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].at(d.getUTCMonth())} ${d.getUTCDate()}`;
  return ts == null ? date : `${date}, ${clock(ts * 1000, tz)}`;
}

/** "since today", "since yesterday", "since Thursday", "since Nov 20". */
export function sinceText(since: string, day: string): string {
  if (since >= day) return "since today";
  if (since === addDays(day, -1)) return "since yesterday";
  const d = new Date(`${since}T12:00:00Z`);
  if (since > addDays(day, -7)) return `since ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].at(d.getUTCDay())}`;
  return `since ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].at(d.getUTCMonth())} ${d.getUTCDate()}`;
}

/** A stress level as the state it reads as; "focused" is a raised heart rate while still (concentration, caffeine or mild stress). */
const STATE_OF: Record<"low" | "medium" | "high", StateKey> = { low: "calm", medium: "focused", high: "stressed" };

/** Today's state and mix (HomeVM.state). */
export async function stateOf(ctx: QueryCtx, row: DayRow | undefined, day: string, isToday: boolean): Promise<DayState | null> {
  const st = row?.stress;
  if (!row?.s1 || row.s1.hrCount === 0 || !st) return null;
  const values = await ctx.store.dailyValues({ from: day, to: day });
  const val = (k: string) => Number(values.find((v) => v.key === k)?.value ?? 0);
  const mix = { calm: st.lowMin, focused: st.mediumMin, stressed: st.highMin, active: val("active_minutes") + val("light_minutes") };
  let now: DayState["now"] = null;
  if (isToday) {
    const moving = (await ctx.store.readSteps(ctx.now - 600, ctx.now + 1)).some((m) => m.v > 0);
    if (moving) now = { key: "active", at: ctx.now * 1000 };
    else if (st.latest && ctx.now - st.latest.ts <= 20 * 60) now = { key: STATE_OF[stressLevel(st.latest.value)], at: st.latest.ts * 1000 };
  }
  return { now, mix };
}

/** The reference app's banners switch from outlook to review at 17:00 (inferred, spec §12 I15). */
export const REVIEW_FROM_MIN = 17 * 60;

type DayScores = { recovery: Metric<number>; strain: Metric<number>; target: [number, number] | null };

/** "Your daily outlook" / "Your day in review" (outlook.ts writes the words). */
export function outlookOf(ctx: QueryCtx, row: DayRow | undefined, s: DayScores, isToday: boolean, extra: { timeline: TimelineItem[]; tonight: Metric<SleepPlanVM>; incomplete?: boolean; sick?: boolean; rest?: number | null }): HomeVM["outlook"] {
  // After midnight, before waking, today is still the day before (src/lib/wakeDay.ts): its review stands.
  const review = !isToday || localMinutes(ctx.now, ctx.timeZone) >= REVIEW_FROM_MIN || localDay(ctx.now, ctx.timeZone) !== ctx.today;
  const st = row?.stress;
  const perform = extra.tonight.value?.plans.find((p) => p.key === "perform");
  return outlookText({
    review,
    isToday,
    recovery: s.recovery.value ?? null,
    drivers: row?.recovery?.value != null ? row.recovery.drivers : [],
    asleepMin: row?.sleep?.main?.asleepMin ?? null,
    needMin: nightNeedMin(row?.sleep) ?? null,
    incomplete: !!extra.incomplete,
    strain: s.strain.value ?? null,
    rest: isToday && !review ? (extra.rest ?? null) : null,
    target: s.target,
    activities: extra.timeline
      .flatMap((t) => (t.kind === "activity" ? [{ name: t.name, minutes: (t.end - t.start) / 60_000 }] : []))
      .sort((a, b) => b.minutes - a.minutes),
    stress:
      st && st.average != null
        ? { lowMin: st.lowMin, mediumMin: st.mediumMin, highMin: st.highMin, longestHigh: st.longestHigh ? { at: clock(st.longestHigh.start * 1000, ctx.timeZone), minutes: st.longestHigh.minutes } : null }
        : null,
    bedtime: perform ? clock(perform.bedtimeAt, ctx.timeZone) : null,
    bedtimePassed: !!perform && ctx.now > perform.bedtimeAt,
    sick: !!extra.sick && !review,
  });
}

const RECOVERY_TITLE = { green: "Ready for strain", yellow: "A steady day", red: "Time to recover" } as const;

/** Today's coach cards from the same templates the detail screens use (Strain Coach, Recovery, Sleep). */
function insightsOf(ctx: QueryCtx, rows: Map<string, DayRow>, row: DayRow | undefined, day: string, s: Pick<DayScores, "strain" | "target">, sick = false, rest: number | null = null): HomeVM["insights"] {
  const out: HomeVM["insights"] = [];
  const target = s.target ? { low: s.target[0], high: s.target[1] } : null;
  const c = coach(s.strain, target, row, sick, false, rest);
  if (c && target && s.strain.value != null) {
    out.push({ key: "strain", title: coachTitle(s.strain, target, row, sick, false, rest) ?? "Strain", body: c, href: "/strain" });
  }
  const r = row?.recovery;
  if (r?.value != null) out.push({ key: "recovery", title: RECOVERY_TITLE[recoveryBand(r.value)], body: recoveryInsight(r.drivers), href: "/recovery" });
  const nowMin = localMinutes(ctx.now, ctx.timeZone);
  const gap = incompleteNight(rows, day, todayOf(ctx), nowMin);
  const sl = sleepInsight(rows, day, ctx.timeZone, todayOf(ctx), nowMin);
  if (sl) out.push({ key: "sleep", title: gap ? "Last night may be incomplete" : "Last night’s sleep", body: sl, href: "/sleep" });
  return out;
}

async function journalWeek(ctx: QueryCtx, day: string): Promise<HomeVM["journalWeek"]> {
  const from = addDays(day, -6);
  const done = new Set((await ctx.store.allJournal()).filter((j) => j.day >= from && j.day <= day).map((j) => j.day));
  return Array.from({ length: 7 }, (_, k) => {
    const d = addDays(from, k);
    return { day: d, done: done.has(d) };
  });
}

/** Raised (or agreeing with a logged illness) counts as the illness flag. */
export const illnessRaised = (hm: DayRow["healthMonitor"]) =>
  !!hm && hm.reason === null && (hm.illness.level === "raised" || (hm.illness.level === "alreadyUnwell" && hm.illness.score >= 50 && hm.illness.signalCount >= 2));

function monitorAlert(row: DayRow | undefined): HomeVM["monitorAlert"] {
  const hm = row?.healthMonitor;
  if (!hm || hm.reason !== null) return null;
  // Only the side that matters: a cooler night or a higher HRV is unusual, not something to warn about.
  const flagged = hm.vitals.filter((v) => isVitalConcern(v.key, v.status));
  const illness = illnessRaised(hm);
  if (!illness && !flagged.length) return null;
  return { kind: illness ? "illness" : "flagged", count: flagged.length, names: flagged.map((v) => VITAL_LABEL[v.key]) };
}

function monitorSummary(row: DayRow | undefined, isToday: boolean): HomeVM["monitor"] {
  const hm = row?.healthMonitor;
  if (!hm) return none(isToday ? "awaiting_sleep_sync" : "band_not_worn");
  if (hm.reason !== null) return none(nightReason(hm.reason, isToday));
  return ok({ inRange: hm.inRange, total: hm.vitals.length, flagged: hm.vitals.filter((v) => isVitalConcern(v.key, v.status)).length });
}

/** `series` is the day's stored energy_bank minute series (loadSeries), fetched by the caller alongside its other reads. */
export function energyBankVM(ctx: QueryCtx, row: DayRow | undefined, day: string, isToday: boolean, series: (number | null)[] | null): Metric<EnergyBankVM> {
  const eb = row?.energyBank;
  if (!eb) return none(isToday ? "awaiting_sleep_sync" : "band_not_worn");
  if (eb.value == null) return none(nightReason(eb.reason, isToday), row?.recovery?.nightsLeft);
  const start = dayStartOf(ctx, day);
  // From where the curve starts: midnight when it carries on from yesterday (the night's recharge shows), else wake.
  const fromM = Math.max(0, Math.floor(((eb.from ?? eb.wake) - start) / 60));
  const untilM = Math.ceil((eb.until - start) / 60);
  const curve = minutePoints(series, start, 5, fromM, untilM).filter((p) => p.v != null);
  return ok(
    {
      current: eb.value,
      band: energyBand(eb.value),
      startLevel: eb.startLevel,
      startAt: ms(eb.wake),
      until: ms(eb.until),
      charged: eb.charged,
      drained: eb.drained,
      curve,
      drains: eb.topDrains.map((d) => ({ label: d.label, kind: d.kind, start: ms(d.start), amount: d.amount })),
      naps: eb.naps.map((n) => ({ start: ms(n.start), end: ms(n.end) })),
    },
    eb.provisional,
  );
}

/** True once any heart rate has synced: a phone-only account (no band) has none. */
const hasBand = async (ctx: QueryCtx) => (await ctx.store.hrBounds()) !== null;

/** My Dashboard's default list: the v1 rows, or the phone metrics for an account that has never synced heart rate (§11 CD2). */
export const dashboardDefault = async (ctx: QueryCtx): Promise<DashboardKey[]> => ((await hasBand(ctx)) ? DASHBOARD_DEFAULT : PHONE_DEFAULT);

/** My Dashboard's chosen metrics in order. Keys no longer in the catalogue are skipped; none chosen means the default list. */
export function dashboardKeys(chosen: readonly string[] | undefined, defaults: DashboardKey[]): DashboardKey[] {
  const keys = (chosen ?? []).filter(isDashboardKey);
  return keys.length ? keys : defaults;
}

type StatSpec = Omit<KeyStat, "key" | "label" | "average" | "sd"> & { pick: (r: DayRow) => number | null | undefined };

const spec = (
  pick: StatSpec["pick"],
  metric: Metric<number>,
  unit: string | undefined,
  direction: KeyStat["direction"],
  href?: string,
  format?: KeyStat["format"],
): StatSpec => ({ pick, metric, ...(unit && { unit }), direction, ...(href && { href }), ...(format && { format }) });

/**
 * Each dashboard metric on `row`'s day: its value path (for averages), the metric with its reason, unit and link, in
 * `units` (weight, distance, elevation, water and temperatures convert; skin temperature as a difference).
 */
function statSpecs(row: DayRow | undefined, isToday: boolean, units: Units = METRIC): Record<DashboardKey, StatSpec> {
  const m = row?.metrics;
  const rhr = (r: DayRow) => r.metrics?.rhrBpm ?? r.sessionRhr ?? null;
  const skin = (r: DayRow) => r.recovery?.inputs.skinTempDev ?? null;
  const skinReason = m?.nightlyTempC != null ? "calibrating" : vitalReason(row, isToday);
  const dailyReason = !row?.s1 || row.s1.hrCount === 0 ? hrReason(row?.s1 ?? null) : "no_data";
  const out = {
    hrv: spec((r) => r.metrics?.hrvMs, maybe(m?.hrvMs, vitalReason(row, isToday, true)), "ms", "up", "/chart?metric=hrv&r=m"),
    rhr: spec(rhr, maybe(row && rhr(row), vitalReason(row, isToday)), "bpm", "down", "/chart?metric=rhr&r=m"),
    resp: spec((r) => r.metrics?.respBpm, maybe(m?.respBpm, vitalReason(row, isToday)), "rpm", "neutral", "/health/monitor"),
    sleep: spec((r) => r.sleep?.performance, sleepMetric(row, isToday), "%", "up", "/sleep"),
    calories: spec((r) => r.metrics?.calories, maybe(m?.calories, dailyReason), "kcal", "neutral", metricHref("calories")),
    steps: spec((r) => r.metrics?.steps, maybe(m?.steps, dailyReason), undefined, "up", metricHref("steps")),
    spo2: spec((r) => r.metrics?.spo2Pct, maybe(m?.spo2Pct, vitalReason(row, isToday)), "%", "up", "/health/monitor"),
    // A change from the skin-temperature baseline, signed ("+0.3"), in either unit.
    skin: spec(skin, maybe(row && skin(row), skinReason), "°C", "toward_zero", "/health/monitor", "signed1"),
  } as Record<DashboardKey, StatSpec>;
  // Shown-only readings: missing simply means the source had none for the day.
  for (const b of BODY_METRICS) {
    const pick = (r: DayRow) => (b.key === "weight" ? r.metrics?.weightKg : r.metrics?.bodyFatPct);
    out[b.key] = spec(pick, maybe(row && pick(row), "no_data"), b.unit, b.direction, b.href, b.format);
  }
  for (const e of EXTRA_METRICS as readonly ExtraMetric[])
    out[e.key as ExtraKey] = spec((r) => r.extra[e.key as ExtraKey], maybe(row?.extra[e.key as ExtraKey], "no_data"), e.unit, e.direction, metricHref(e.key), e.format);
  for (const key of Object.keys(out) as DashboardKey[]) {
    const s = out[key];
    const conv = conversionFor(s.unit, units, { delta: key === "skin" });
    if (conv) out[key] = { ...s, unit: conv.unit, pick: shownPick(s.pick, conv), metric: { ...s.metric, value: mapFinite(s.metric.value, (v) => shown(v, conv)) } };
  }
  return out;
}

/** The dashboard rows for `keys`, in that order, each against its mean over the 30 days before `day`. */
export function keyStats(rows: Map<string, DayRow>, day: string, isToday: boolean, keys: DashboardKey[], units: Units = METRIC, byNow: ReadonlyMap<string, number> | null = null): KeyStat[] {
  const specs = statSpecs(rows.get(day), isToday, units);
  return keys.map((key) => {
    const { pick, ...s } = specs[key];
    // Today's running totals (steps, calories…) compare with the same hours of the past 30 days, not their whole days.
    const { mean, sd, scaled } = priorStatsByNow(rows, day, pick, isToday && RUNNING_TOTALS.has(key) ? byNow : null, key);
    return { key, label: DASHBOARD_LABEL[key], ...s, average: mean, ...(scaled && { averageLabel: AVG_BY_NOW }), ...(sd !== undefined && { sd }) };
  });
}

/** Catalogue metrics with no value on `day` or in the 30 days before it: the editor marks them "No data yet". */
function emptyKeys(rows: Map<string, DayRow>, day: string, isToday: boolean): DashboardKey[] {
  const specs = statSpecs(rows.get(day), isToday);
  const days = Array.from({ length: 31 }, (_, k) => rows.get(addDays(day, -k))).filter((r): r is DayRow => !!r);
  return DASHBOARD_METRICS.map((m) => m.key).filter((key) => !days.some((r) => finite(specs[key].pick(r))));
}

/**
 * The band recorded no heart rate on `day` but the phone counted something: Home leads with those numbers (§11 CD2).
 * Null when the band was worn, or when the phone recorded nothing either.
 */
function phoneDay(rows: Map<string, DayRow>, day: string, isToday: boolean, units: Units, byNow: ReadonlyMap<string, number> | null = null): KeyStat[] | null {
  const row = rows.get(day);
  if (!row || (row.s1 && row.s1.hrCount > 0)) return null;
  // Calories alone is the source's resting-burn estimate, there with or without a phone: it needs movement too.
  if (!row.metrics?.steps && !row.extra.distance && !row.activities.length) return null;
  const stats = keyStats(rows, day, isToday, PHONE_STATS, units, byNow).filter((s) => s.metric.value !== null);
  return stats.length ? stats : null;
}

/**
 * The latest complete week or month with a report: of the three newest periods of the kind, the first that is not
 * partial and has data. The web reads its `reports` table; here the pipeline's stage 2 writes them to the Store.
 */
export async function latestReport(ctx: QueryCtx, kind: "week" | "month"): Promise<HomeVM["weeklyTeaser"]> {
  const pattern = kind === "week" ? /^\d{4}-W\d{2}$/ : /^\d{4}-\d{2}$/;
  const rows = (await ctx.store.getReports())
    .filter((r) => pattern.test(r.period))
    .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0))
    .slice(0, 3);
  for (const r of rows) {
    const d = r.data;
    if (!d.partial && d.days > 0) return { period: r.period, start: d.start, end: d.end };
  }
  return null;
}
