// Reads Health Connect for a window of days and writes Halo rows through the Store.
// Sleep, workouts and the nightly/daily records are read for the whole window (small: a handful per day);
// heart rate and steps are read one local day at a time and written as they come, so a 180-day first sync
// never holds more than a day of samples.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getChanges } from "react-native-health-connect";
import { READ_TYPES, ensureInitialized, permissionState, readAll, type ReadType } from "@/health/connect";
import { deriveDayExtras, restingHrOn, type Interval } from "@/health/derive";
import {
  mapDailyValuesSteps,
  mapExercisesSteps,
  mapExternalEntries,
  mapHrSteps,
  mapMetricsSteps,
  mapSleep,
  largestSourceSteps,
  mapSteps,
  MAX_PERIOD_DAYS,
  stepsPerDaySteps,
  ts,
  type HealthInput,
  type HeartRateRecord,
  type StepsRecord,
} from "@/health/import";
import type { Store } from "@/data/store";
import type { DailyValue, HrSample, StepsMinute } from "@/data/types";
import { setRebuilding } from "@/lib/rebuilding";
import { addDays, daysBetween, localDay, localMidnight } from "@/lib/time";
import { slice, sliced } from "@/lib/yield";
import { Fingerprint } from "@/pipeline/hash";
import { resolveMaxHr } from "@/pipeline/index";
import { forgetChanges, readImportState, TOKEN_KEY, TYPES_KEY, writeImportState } from "@/health/importState";
import { applySourcePolicySteps, getSourcePolicy, originBreakdown, originFilter, TAIL_TYPES, type SourcePolicy } from "@/health/sourcePolicy";

export { forgetChanges };

/**
 * The importer's mapping version: bump when the importer's mapping changes (import.ts, derive.ts, the source policy, or
 * what sync.ts writes), so installed apps re-import the whole history window once under the new mapping and replace
 * what the old one wrote. 1: the first port. 2: the formula audit (steps and other measured totals from the largest
 * source, derived minutes on heart-rate reserve from the largest source's steps, staged nights' stage minutes kept) and
 * the source policy (Fitbit only by default). 3: reads start READ_LEAD_S before the window (Health Connect returns a
 * record only to the read its start falls in), so the window's first day keeps the night that began the evening before:
 * every day became the first day of some incremental sync, which rewrote its row without that night (no skin
 * temperature, nightly vitals from the fallback windows, a nap promoted to the main sleep, the night's minutes counted
 * as sedentary); heart-rate and steps records running over midnight keep their samples after it. 4: workouts carry
 * their total calories (what Fitbit shows for a workout), so every stored workout is read again to get them.
 */
export const IMPORT_VERSION = 4;

/**
 * How far before the window's first local midnight the reads start. Health Connect returns a record only to a read whose
 * range holds its start (AOSP RecordHelper.getReadTableWhereClause: start time, or an instant's time, in [start, end)),
 * not to every read it overlaps. A day's night begins the evening before, and so can its nightly readings, its skin
 * temperature and a heart-rate or steps record running over midnight. Rows are written only for the window's days, so
 * the lead day is never rewritten from the part of its records the lead caught.
 */
export const READ_LEAD_S = 86_400;
/** A menstruation period runs for days: read back far enough that one begun before the window covers its flow days. */
const PERIOD_LEAD_S = MAX_PERIOD_DAYS * 86_400;

type HeartRateRecords = HeartRateRecord[];
type StepsRecords = StepsRecord[];
type RecordsOf<T extends "HeartRate" | "Steps"> = T extends "HeartRate" ? HeartRateRecords : StepsRecords;

/** Records once each (by Health Connect id; a record without one is kept), in their first order. */
function uniqueRecords<T extends { metadata?: { id?: string } }>(records: T[]): T[] {
  const seen = new Set<string>();
  return records.filter((r) => {
    const id = r.metadata?.id;
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export const DEFAULT_HISTORY_DAYS = 180;
/** Without ReadHealthDataHistory, Health Connect serves only the 30 days before the grant. */
export const HISTORY_DAYS_WITHOUT_PERMISSION = 30;
/** Days the first import reads, so Halo is usable quickly; the next sync backfills the rest of the window. */
export const FIRST_SYNC_DAYS = 30;
/** Later syncs re-read this many days before the last sync so late-arriving Fitbit writes are picked up. */
export const RESYNC_DAYS = 3;

export type SyncOptions = {
  timeZone: string;
  now?: Date;
  historyDays?: number;
  /** Re-read the whole history window, whatever changed. */
  full?: boolean;
  onProgress?: (step: string, done: number, total: number) => void;
};

export type SyncResult = {
  /** First and last local day of the window, "YYYY-MM-DD". */
  from: string;
  to: string;
  /** Rows written per kind, plus records read per type. */
  counts: Record<string, number>;
  /** Hints, never errors: "history_permission_missing", "permission_missing:<Type>", "no_fitbit_records". */
  warnings: string[];
  /** A hash of every row this import wrote, in order: two imports with the same one wrote the same thing. */
  fingerprint?: string;
  /** The days this import marked for stage 1 (intraday dirty). */
  marked?: string[];
};

// Health Connect's changes feed: a token per sync, so the next sync learns about every record written since, including
// history the health app backfills with old dates (it does so when a data type is first shared), which a "last few
// days" window would never see. Kept outside the Store (importState.ts).
/** Pages of changes to walk before giving up and re-reading everything. */
const MAX_CHANGE_PAGES = 400;

/**
 * Whether this sync reads the whole history window, and whether it re-imports it: clears what the earlier imports wrote
 * for those days first, because the importer's version or the source policy changed (or nothing was recorded yet), so
 * a day the new mapping leaves empty doesn't keep old values. Pure, for the tests.
 */
export function windowPlan(a: {
  requested: boolean;
  lastSyncTs: number | null;
  hasNights: boolean;
  hasToken: boolean;
  newlyGranted: number;
  imported: { version: number; policy: string } | null;
  policy: SourcePolicy;
  importVersion?: number;
}): { full: boolean; reimport: boolean } {
  const reimport = !a.imported || a.imported.version < (a.importVersion ?? IMPORT_VERSION) || a.imported.policy !== a.policy;
  // No nights yet is no reason to re-read everything: the changes token reports nights that arrive later, old dates included.
  const full = reimport || a.requested || a.lastSyncTs === null || !a.hasToken || a.newlyGranted > 0;
  return { full, reimport };
}

/** How many syncs in a row the changes call has failed. */
const CHANGES_FAILED_KEY = "pulse.hc.changesFailed";

const recordStart = (r: { time?: string; startTime?: string }): number | null => {
  const iso = r.time ?? r.startTime;
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

/** What changed since `token`: the earliest start among other records (a backfill), and the sleep and workouts edited
 *  (their start and end) or deleted (their ids). */
export type ChangeScan = { earliest: number | null; edited: { id: string | null; startTs: number; endTs: number; type: "SleepSession" | "ExerciseSession" }[]; deleted: string[] };

/** A change's record kind: by its type when the record carries one, else by shape (a sleep has stages, a workout a type). */
function changedKind(r: object): "SleepSession" | "ExerciseSession" | null {
  const t = (r as { recordType?: unknown }).recordType;
  if (t === "SleepSession" || t === "ExerciseSession") return t;
  if (typeof t === "string") return null;
  return "stages" in r ? "SleepSession" : "exerciseType" in r ? "ExerciseSession" : null;
}

async function changesSince(token: string): Promise<ChangeScan | "expired"> {
  let tok = token;
  const scan: ChangeScan = { earliest: null, edited: [], deleted: [] };
  for (let page = 0; page < MAX_CHANGE_PAGES; page++) {
    const res = await getChanges({ changesToken: tok });
    if (res.changesTokenExpired) return "expired";
    for (const c of res.upsertionChanges) {
      const r = c.record as { time?: string; startTime?: string; endTime?: string; metadata?: { id?: string } };
      const t = recordStart(r);
      if (t === null) continue;
      const kind = changedKind(r);
      if (kind) scan.edited.push({ id: r.metadata?.id ?? null, startTs: t, endTs: r.endTime ? Math.floor(Date.parse(r.endTime) / 1000) : t, type: kind });
      else if (scan.earliest === null || t < scan.earliest) scan.earliest = t;
    }
    for (const d of res.deletionChanges) scan.deleted.push(d.recordId);
    tok = res.nextChangesToken;
    if (!res.hasMore) return scan;
  }
  return "expired";
}

/** Days in order, grouped into runs of consecutive days: ["10-01","10-02","10-05"] → [["10-01","10-02"],["10-05","10-05"]]. */
export function dayRuns(days: string[]): [string, string][] {
  const sorted = [...new Set(days)].sort();
  const runs: [string, string][] = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[1], 1) === d) last[1] = d;
    else runs.push([d, d]);
  }
  return runs;
}

/** Types read once for the whole window; HeartRate and Steps are read per day. */
const WINDOW_TYPES = READ_TYPES.filter((t) => t !== "HeartRate" && t !== "Steps");

export async function syncHealthConnect(store: Store, opts: SyncOptions): Promise<SyncResult> {
  const tz = opts.timeZone;
  const now = opts.now ?? new Date();
  const nowTs = Math.floor(now.getTime() / 1000);
  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  const progress = opts.onProgress ?? (() => {});
  const fp = new Fingerprint();
  const marked: string[] = [];

  try {
    const perms = await permissionState();
    const granted = new Set<ReadType>(perms.granted);
    for (const t of perms.missing) warnings.push(`permission_missing:${t}`);

    // Window. A full window (the last `historyDays` days, 30 without the history permission) on the first sync, until a
    // night has arrived, when Halo was granted a type it couldn't read before, when the changes token is missing or
    // expired, or on request. Otherwise from 3 days before the last sync, widened back to the oldest record Health
    // Connect received since then (a health app backfilling history writes old dates).
    const state = await store.getSyncState();
    const today = localDay(nowTs, tz);
    let days = opts.historyDays ?? DEFAULT_HISTORY_DAYS;
    if (!perms.history && days > HISTORY_DAYS_WITHOUT_PERMISSION) {
      days = HISTORY_DAYS_WITHOUT_PERMISSION;
      warnings.push("history_permission_missing");
    }
    const historyFrom = addDays(today, -(days - 1));
    const firstSync = state.lastSyncTs === null && opts.historyDays === undefined;
    const firstFrom = firstSync ? addDays(today, -(Math.min(days, FIRST_SYNC_DAYS) - 1)) : historyFrom;
    // History the first import left out (or a window that grew): read once, then firstDay covers it.
    const backfill = !firstSync && !!state.firstDay && state.firstDay > historyFrom;
    const hasNights = (await store.allSessions()).length > 0;
    const [token, typesJson] = await Promise.all([
      AsyncStorage.getItem(TOKEN_KEY).catch(() => null),
      AsyncStorage.getItem(TYPES_KEY).catch(() => null),
    ]);
    const grantedTypes = [...granted].sort();
    const knownTypes = new Set<string>(typesJson ? (JSON.parse(typesJson) as string[]) : []);
    const newlyGranted = grantedTypes.filter((t) => !knownTypes.has(t));

    // Which records count (sourcePolicy.ts), and whether the stored rows were imported under this mapping and policy.
    const policy = await getSourcePolicy();
    const origins = originFilter(policy);
    const plan = windowPlan({
      requested: !!opts.full,
      lastSyncTs: state.lastSyncTs,
      hasNights,
      hasToken: !!token,
      newlyGranted: newlyGranted.length,
      imported: await readImportState(),
      policy,
    });
    if (plan.reimport) {
      await forgetChanges();
      counts.reimport = 1;
    }

    let fromDay: string;
    /** Days of sleep or workouts edited or deleted at the source since the last sync: re-imported alone, not the days between. */
    const editedDays = new Set<string>();
    /**
     * The days among them that need clearing first: where a record Halo holds was deleted, or changed (its stored
     * copy may have stages or a length the new one no longer has, which writing over it would leave behind). A night
     * or workout that is simply new needs none: it is written in. Every upsert used to count, and Fitbit writes last
     * night's sleep each morning, so most days' first sync cleared and re-read its whole window.
     */
    const removedDays = new Set<string>();
    /** The changes call failed: this run reads the ordinary window, and the token must not move past what it missed. */
    let changesFailed = false;
    // (plan.full already covers a missing token or first sync; repeated so the else branch can rely on both.)
    if (plan.full || !token || state.lastSyncTs === null || backfill) {
      fromDay = firstFrom;
      counts.full = 1;
      if (backfill) counts.backfill = 1;
    } else {
      // A failed call (a rate limit, Health Connect busy) is not an expired token: it gets the ordinary recent window
      // and keeps the token, rather than a read of the whole history.
      const changed = await changesSince(token).catch(() => null);
      fromDay = localDay(state.lastSyncTs - RESYNC_DAYS * 86_400, tz);
      if (changed === null) {
        changesFailed = true;
        counts.changesFailed = 1;
      } else if (changed === "expired") {
        fromDay = historyFrom;
        counts.full = 1;
      } else {
        if (changed.earliest !== null) {
          const backfill = localDay(changed.earliest, tz);
          if (backfill < fromDay) fromDay = backfill;
          counts.backfillFrom = 1;
        }
        // An edited night counts on its start and wake days; a workout on its own. A deleted one, on the day Halo kept it.
        for (const e of changed.edited) {
          editedDays.add(localDay(e.startTs, tz));
          if (e.type === "SleepSession") editedDays.add(localDay(e.endTs, tz));
        }
        if (changed.deleted.length || changed.edited.length) {
          const gone = new Set(changed.deleted);
          // A change to a record Halo already holds (by its id, or with no id to tell by): cleared like a deletion,
          // on the day it was kept and the days it now covers.
          const rewritten = new Set(changed.edited.map((e) => e.id).filter((id): id is string => !!id));
          for (const e of changed.edited) {
            if (e.id) continue;
            removedDays.add(localDay(e.startTs, tz));
            if (e.type === "SleepSession") removedDays.add(localDay(e.endTs, tz));
          }
          for (const x of [...(await store.allSessions()), ...(await store.allExercises({ raw: true }))]) {
            if (gone.has(x.id)) {
              editedDays.add(x.day);
              removedDays.add(x.day);
            } else if (rewritten.has(x.id)) {
              removedDays.add(x.day);
              const e = changed.edited.find((y) => y.id === x.id)!;
              removedDays.add(localDay(e.startTs, tz));
              if (e.type === "SleepSession") removedDays.add(localDay(e.endTs, tz));
            }
          }
        }
      }
      if (fromDay < historyFrom) fromDay = historyFrom;
    }

    // The next sync's token, taken before reading so records written during the read are reported again next time.
    await ensureInitialized();
    const nextToken = grantedTypes.length
      ? (await getChanges({ recordTypes: grantedTypes as ReadType[] }).catch(() => null))?.nextChangesToken ?? null
      : null;
    // The import of the days fromDay..toDay (from the reads' lead before them); `replace` clears what earlier imports
    // wrote for them first, so a record the source deleted or moved doesn't stay.
    let recordsKept = 0;
    let done = 0;
    let total = 0;
    // One type's read of the whole window can run for minutes with no step finished; each page still reports, so the
    // run lock's heartbeat (runSync.ts) keeps going and the other runtime does not take a live run for a dead one.
    // At most every few seconds, and under the step already showing, so the label does not flicker between reads.
    let lastStep = "";
    let lastAlive = 0;
    const step = (name: string, d: number, t: number) => {
      lastStep = name;
      progress(name, d, t);
    };
    const alive = (type: string) => () => {
      if (Date.now() - lastAlive < 5000) return;
      lastAlive = Date.now();
      progress(lastStep || `read:${type}`, done, total);
    };
    const importRange = async (fromDay: string, toDay: string, replace: boolean) => {
      const dayCount = daysBetween(fromDay, toDay) + 1;
      const endTs = toDay === today ? nowTs : Math.min(nowTs, localMidnight(addDays(toDay, 1), tz));
      const windowStart = localMidnight(fromDay, tz);
      /** The window's whole-window read for `type`, from its lead before the first midnight (READ_LEAD_S). */
      const range = (type: ReadType) => ({ start: new Date((windowStart - (type === "MenstruationPeriod" ? PERIOD_LEAD_S : READ_LEAD_S)) * 1000), end: new Date(endTs * 1000) });
      /** Only the window's days are written: a lead day's rows would be rebuilt from part of its records. */
      const inWindow = <T extends { day: string }>(xs: T[]) => xs.filter((x) => x.day >= fromDay && x.day <= toDay);

      total = WINDOW_TYPES.length + dayCount + 1;
      done = 0;
      fp.add(`range ${fromDay} ${toDay} ${replace}`);

      // The mapping below is sliced (src/lib/yield.ts): its record loops pause, and the steps between them await slice(),
      // so taps and scrolling get the JS thread every few milliseconds while a sync runs. It changes no result.

      // 1. Whole-window reads.
      const input: HealthInput = {};
      for (const type of WINDOW_TYPES) {
        step(`read:${type}`, done, total);
        if (granted.has(type)) {
          const records = await sliced(applySourcePolicySteps(type, await readAll(type, range(type), undefined, TAIL_TYPES.has(type) ? undefined : origins, alive(type)), policy, tz));
          (input as Record<string, unknown[]>)[type] = records;
          counts[`read:${type}`] = records.length;
          recordsKept += records.length;
        }
        done++;
      }

      // Health Connect carries no activity minutes, Active Zone Minutes or daily average heart rate, so each day's are
      // derived from its heart rate and steps as they are read (derive.ts). Sleep and workouts bound the sedentary minutes;
      // max HR is the profile's, as the pipeline resolves it.
      const profile = await store.getProfile();
      const maxHr = profile ? resolveMaxHr(profile, today) : null;
      const spans = (xs: { startTime: string; endTime: string }[] | undefined): Interval[] => (xs ?? []).map((r) => ({ startTs: ts(r.startTime), endTs: ts(r.endTime) }));
      const sleepSpans = spans(input.SleepSession);
      const exerciseSpans = spans(input.ExerciseSession);
      const touching = (xs: Interval[], lo: number, hi: number) => xs.filter((x) => x.endTs > lo && x.startTs < hi);
      // Fitbit's zones sit on heart-rate reserve, so each day needs its resting HR: this window's readings, and the stored
      // ones from before it (restingHrOn carries the newest forward up to 30 days, else 60 bpm).
      const restingReadings: [string, number][] = [
        ...(await store.allMetrics()).flatMap((m): [string, number][] => (m.rhrBpm != null ? [[m.day, m.rhrBpm]] : [])),
        ...(input.RestingHeartRate ?? [])
          .map((r) => ({ t: ts(r.time), bpm: r.beatsPerMinute }))
          .sort((a, b) => a.t - b.t)
          .map((r): [string, number] => [localDay(r.t, tz), r.bpm]),
      ];
      const derived: DailyValue[] = [];

      // A re-import replaces: what earlier imports wrote for these days goes before the new rows are written, so a day the
      // new mapping or policy leaves without steps, a workout or a derived minute doesn't keep the old one. The first day
      // goes too: the reads' lead (READ_LEAD_S) brings back its night, which began before the window.
      // It goes piece by piece, each just ahead of what replaces it: a day's samples as the loop reaches the day (2),
      // the days' rows once everything to write is in hand (3). Cleared whole and up front, a run that Android stopped
      // part-way through 180 days of heart rate left the history empty, and the next run began by emptying it again.
      if (replace) setRebuilding(true);

      // 2. Per-day heart rate and steps, written as they come. A record comes back with the day its start falls in, so one
      // running over midnight carries its later samples into the next day (`spill`); the first day reads the lead for
      // records begun before the window.
      const stepsByDay = new Map<string, number>();
      const dirty: string[] = [];
      let hrCount = 0;
      let stepCount = 0;
      const spill: { HeartRate: HeartRateRecords; Steps: StepsRecords } = { HeartRate: [], Steps: [] };
      /** The day's records of `type`: those begun on it, and those begun before it that run past its midnight. */
      const dayRecords = async <T extends "HeartRate" | "Steps">(type: T, i: number, dayStart: number, dayRange: { start: Date; end: Date }) => {
        const read = await sliced(applySourcePolicySteps(type, await readAll(type, dayRange, undefined, TAIL_TYPES.has(type) ? undefined : origins, alive(type)), policy, tz));
        recordsKept += read.length;
        const before =
          i === 0
            ? await sliced(applySourcePolicySteps(type, await readAll(type, { start: new Date((dayStart - READ_LEAD_S) * 1000), end: dayRange.start }, undefined, TAIL_TYPES.has(type) ? undefined : origins, alive(type)), policy, tz))
            : spill[type];
        return uniqueRecords([...before.filter((r) => ts(r.endTime) > dayStart), ...read]) as RecordsOf<T>;
      };
      for (let i = 0; i < dayCount; i++) {
        const day = addDays(fromDay, i);
        step(`read:day:${day}`, done, total);
        const dayStart = localMidnight(day, tz);
        const nextMidnight = localMidnight(addDays(day, 1), tz);
        const dayEnd = Math.min(nextMidnight, endTs);
        if (dayEnd <= dayStart) {
          done++;
          continue;
        }
        const clip = { startTs: dayStart, endTs: dayEnd };
        const dayRange = { start: new Date(dayStart * 1000), end: new Date(dayEnd * 1000) };
        if (replace) await store.clearImported({ from: day, to: day }, dayStart, dayEnd === endTs ? endTs + 1 : dayEnd, true);
        let touched = false;
        let hr: HrSample[] = [];
        let minutes: StepsMinute[] = [];
        /** The day's largest source's steps per minute, for the derived activity minutes. */
        let deriveSteps: StepsMinute[] = [];
        if (granted.has("HeartRate")) {
          const hrRecords = await dayRecords("HeartRate", i, dayStart, dayRange);
          spill.HeartRate = hrRecords.filter((r) => ts(r.endTime) > nextMidnight);
          hr = await sliced(mapHrSteps(hrRecords, clip));
          fp.samples(hr, (x) => x.bpm);
          if (hr.length) {
            await store.putHr(hr);
            hrCount += hr.length;
            touched = true;
          }
        }
        if (granted.has("Steps")) {
          const records = await dayRecords("Steps", i, dayStart, dayRange);
          spill.Steps = records.filter((r) => ts(r.endTime) > nextMidnight);
          minutes = mapSteps(records, clip);
          fp.samples(minutes, (x) => x.v);
          if (minutes.length) {
            await store.putSteps(minutes);
            stepCount += minutes.length;
            touched = true;
            for (const [d, v] of await sliced(stepsPerDaySteps(records, tz, clip))) stepsByDay.set(d, (stepsByDay.get(d) ?? 0) + v);
            deriveSteps = largestSourceSteps(records, clip);
          }
        }
        if (maxHr !== null && touched) {
          await slice();
          const extras = deriveDayExtras({
            start: dayStart,
            end: nextMidnight,
            hr,
            steps: deriveSteps,
            maxHr,
            restingHr: restingHrOn(day, restingReadings),
            sleep: touching(sleepSpans, dayStart, nextMidnight),
            exercises: touching(exerciseSpans, dayStart, nextMidnight),
          });
          for (const v of extras) derived.push({ day, ...v });
        }
        if (touched) dirty.push(day);
        done++;
        await slice();
      }
      counts.hr = (counts.hr ?? 0) + hrCount;
      counts.steps = (counts.steps ?? 0) + stepCount;

      // 3. Map and write the rest: the window's days only (the lead day's rows would be built from part of its records).
      step("write", done, total);
      const sleep = mapSleep(input.SleepSession ?? [], tz);
      const sessions = inWindow(sleep.sessions);
      const sessionIds = new Set(sessions.map((s) => s.id));
      const segments = sleep.segments.filter((g) => sessionIds.has(g.sessionId));
      await slice();
      const exercises = inWindow(await sliced(mapExercisesSteps(input.ExerciseSession ?? [], input.ActiveCaloriesBurned, input.Distance, tz, input.TotalCaloriesBurned)));
      const dailyValues = [...inWindow(await sliced(mapDailyValuesSteps(input, tz))), ...derived];
      const metrics = inWindow(await sliced(mapMetricsSteps(input, sessions, stepsByDay, tz)));
      await slice();
      // Water, food and cycle logs made in Fitbit: the window's rows are replaced, so what Fitbit deleted goes too.
      const external = inWindow(mapExternalEntries(input, tz));

      // The days' rows go now, with their replacements mapped and ready: written straight after.
      if (replace) await store.clearImported({ from: fromDay, to: toDay }, 0, 0);
      if (sessions.length) await store.upsertSessions(sessions, segments);
      if (exercises.length) await store.upsertExercises(exercises);
      if (dailyValues.length) await store.upsertDailyValues(dailyValues);
      if (metrics.length) await store.upsertMetrics(metrics);
      await store.replaceExternalEntries({ from: fromDay, to: toDay }, external);
      // A replaced range is recomputed whole, not only the days that got samples back: its scores were kept through
      // the clear, and a day that lost its samples would otherwise keep a score computed from them.
      const rescore = replace ? Array.from({ length: dayCount }, (_, i) => addDays(fromDay, i)) : dirty;
      if (rescore.length) await store.markIntradayDirty(rescore);
      marked.push(...rescore);
      fp.add(JSON.stringify([sessions, segments, exercises, dailyValues, metrics, external]));
      counts.sessions = (counts.sessions ?? 0) + sessions.length;
      counts.segments = (counts.segments ?? 0) + segments.length;
      counts.exercises = (counts.exercises ?? 0) + exercises.length;
      counts.dailyValues = (counts.dailyValues ?? 0) + dailyValues.length;
      counts.derived = (counts.derived ?? 0) + derived.length;
      counts.externalEntries = (counts.externalEntries ?? 0) + external.length;
      counts.metrics = (counts.metrics ?? 0) + metrics.length;
      done++;
    };

    const removedInWindow = [...removedDays].some((d) => d >= fromDay);
    await importRange(fromDay, today, plan.reimport || removedInWindow);
    // Sleep and workouts edited at the source before the window: only their days, each re-imported in place.
    const older = dayRuns([...editedDays].filter((d) => d < fromDay && d >= historyFrom));
    for (const [a, b] of older) await importRange(a, b, true);
    if (editedDays.size) counts.editedDays = editedDays.size;

    // Under "Fitbit only", nothing at all from the Fitbit app means the policy is hiding everything (another band's app,
    // or Google Health not sharing yet): say so rather than show an empty Halo.
    if (policy === "fitbit_only" && recordsKept === 0 && plan.full) warnings.push("no_fitbit_records");

    const firstDay = state.firstDay && state.firstDay < fromDay ? state.firstDay : fromDay;
    await store.setSyncState({ lastSyncTs: nowTs, firstDay, lastError: null });
    // No new token because the call failed: the old one stays, so the next sync is told again what this one read,
    // rather than losing its place and reading the whole history.
    // After a failed changes call the old token stays too: saving the new one would skip whatever the failed call
    // would have reported (a backfill, an older edit). Three failures running and it is forgotten, so the next sync
    // reads the whole history rather than staying on the short window for good.
    const failures = changesFailed ? Number((await AsyncStorage.getItem(CHANGES_FAILED_KEY).catch(() => null)) ?? 0) + 1 : 0;
    if (changesFailed && failures >= 3) {
      await forgetChanges();
      await AsyncStorage.multiRemove([CHANGES_FAILED_KEY]).catch(() => {});
    } else if (changesFailed) {
      await AsyncStorage.setItem(CHANGES_FAILED_KEY, String(failures)).catch(() => {});
    } else {
      await AsyncStorage.multiRemove([CHANGES_FAILED_KEY]).catch(() => {});
      if (nextToken) await AsyncStorage.multiSet([[TOKEN_KEY, nextToken], [TYPES_KEY, JSON.stringify(grantedTypes)]]).catch(() => {});
      else if (!grantedTypes.length) await forgetChanges();
    }
    // Recorded last: a sync that fails part-way re-imports again next time.
    await writeImportState({ version: IMPORT_VERSION, policy });
    progress("done", done, total);
    return { from: fromDay, to: today, counts, warnings, fingerprint: fp.digest(), marked };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await store.setSyncState({ lastError: message }).catch(() => {});
    throw e;
  } finally {
    setRebuilding(false);
  }
}

/** `origins`: "app/device: count" per origin and device type (sourcePolicy.ts originBreakdown). */
export type HealthConnectDescription = { type: ReadType; count: number; origins: string[]; latest: string | null; error?: string };

/** What Health Connect holds for the last `days` days, per type: a diagnostics list for the Settings screen. */
export async function describeHealthConnect(days = 7, now = new Date()): Promise<HealthConnectDescription[]> {
  const range = { start: new Date(now.getTime() - days * 86_400_000), end: now };
  const out: HealthConnectDescription[] = [];
  for (const type of READ_TYPES) {
    try {
      const records = await readAll(type, range);
      let latest: number | null = null;
      for (const r of records) {
        const t = recordStart(r as { time?: string; startTime?: string });
        if (t !== null && (latest === null || t > latest)) latest = t;
      }
      // Every app and device that wrote this type, with counts ("com.fitbit.FitbitMobile/watch: 412"), whatever the
      // source policy keeps, so the list shows what the policy leaves out too.
      out.push({ type, count: records.length, origins: originBreakdown(records), latest: latest === null ? null : new Date(latest * 1000).toISOString() });
    } catch (e) {
      out.push({ type, count: 0, origins: [], latest: null, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
