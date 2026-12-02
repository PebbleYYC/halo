// The storage contract every layer talks to: the importer writes rows, the pipeline reads rows and writes scores,
// the screen queries read both. One implementation on expo-sqlite (db.ts); tests may use an in-memory one.
import type { DailyValue, Exercise, HealthRecord, HrSample, JournalEntry, Metrics, Profile, Segment, Session, StepsMinute, SyncState } from "./types";
import type { Stage1Activity, Stage1Day, Stage2Row } from "@/pipeline/types";
import type { Report } from "@/core/algorithms/reports";
import type { ExerciseEdit } from "./exerciseEdits";
import type { ActivityCostResult } from "@/core/algorithms/activityCost";
import type { DetectedActivity } from "@/core/algorithms/autoWorkout";

export type DayRange = { from: string; to: string };

export interface Store {
  // Profile and sync
  getProfile(): Promise<Profile | null>;
  setProfile(p: Profile): Promise<void>;
  getSyncState(): Promise<SyncState>;
  setSyncState(s: Partial<SyncState>): Promise<void>;

  // Rows (upsert by primary key; the importer re-reads the last few days each sync)
  upsertMetrics(rows: Metrics[]): Promise<void>;
  upsertSessions(rows: Session[], segments: Segment[]): Promise<void>;
  upsertExercises(rows: Exercise[]): Promise<void>;
  /** Samples are keyed by ts; re-imports overwrite. */
  putHr(samples: HrSample[]): Promise<void>;
  /** Replaces every stored heart-rate sample in [lo, hi) with `samples` (a better source for that span). */
  replaceHr(lo: number, hi: number, samples: HrSample[]): Promise<void>;
  putSteps(minutes: StepsMinute[]): Promise<void>;
  upsertDailyValues(rows: DailyValue[]): Promise<void>;
  setJournal(entry: JournalEntry): Promise<void>;
  deleteJournal(day: string, tag: string): Promise<void>;
  /**
   * Drops what an importer wrote for the days in `range` (daily metrics, sleep sessions and their segments, workouts,
   * daily values and health records, by their `day`), the Health Connect log entries there (`source:
   * "health_connect"`) and the heart-rate and step samples with fromTs <= ts < toTs, before a re-import writes them
   * afresh. Those days' scores and series stay, so the screens keep showing them until the scoring run that follows
   * the import replaces each one. Halo's own logs, the journal and the profile stay.
   */
  /** `samplesOnly`: only the heart-rate and step samples in fromTs..toTs, leaving the days' rows (a re-import clears each day's samples as it reaches the day). With toTs <= fromTs, only the rows. */
  clearImported(range: DayRange, fromTs: number, toTs: number, samplesOnly?: boolean): Promise<void>;
  /** Removes sleep sessions and their segments by id: nights the source no longer has (deleted in Fitbit). */
  deleteSessions(ids: string[]): Promise<void>;
  /** Removes workouts by id: workouts the source no longer has. */
  deleteExercises(ids: string[]): Promise<void>;
  /** The person's edits to imported workouts; `allExercises` already applies them. */
  exerciseEdits(): Promise<ExerciseEdit[]>;
  /** The workout as imported, before any edit. */
  importedExercise(id: string): Promise<Exercise | null>;
  setExerciseEdit(edit: ExerciseEdit): Promise<void>;
  clearExerciseEdit(id: string): Promise<void>;
  /** ECG readings and irregular-rhythm notifications (Google Health only), upserted by id. */
  upsertHealthRecords(rows: HealthRecord[]): Promise<void>;
  /** Days whose intraday samples changed since the pipeline last ran (stage 1 reruns them). */
  markIntradayDirty(days: string[]): Promise<void>;
  takeIntradayDirty(): Promise<string[]>;
  /** The dirty days, left in place: the scoring run reads them, and takes them only once it has redone them. */
  intradayDirty(): Promise<string[]>;

  // Reads
  allMetrics(): Promise<Metrics[]>;
  allSessions(): Promise<Session[]>;
  segmentsFor(sessionIds: string[]): Promise<Segment[]>;
  /** Workouts with the person's edits applied (deleted ones left out); `raw`: as imported, for the importers. */
  allExercises(opts?: { raw?: boolean }): Promise<Exercise[]>;
  allJournal(): Promise<JournalEntry[]>;
  dailyValues(range?: DayRange): Promise<DailyValue[]>;
  /** Every day's value for one key, by day. */
  valuesForKey(key: string): Promise<DailyValue[]>;
  /** Health records with day <= `toDay` (every one without), newest first. */
  healthRecords(toDay?: string): Promise<HealthRecord[]>;
  /** HR with lo <= ts < hi, ascending. */
  readHr(lo: number, hi: number): Promise<HrSample[]>;
  readSteps(lo: number, hi: number): Promise<StepsMinute[]>;
  hrBounds(): Promise<{ first: number; last: number } | null>;

  // Scores (JSON blobs per day, the pipeline's memo and the screens' source)
  getScores(day: string): Promise<ScoreRow | null>;
  scoresIn(range: DayRange): Promise<ScoreRow[]>;
  /** Only each day's sleep-need and high-stress minutes, parsing two columns not fourteen (the headache pattern over months). */
  bodySignalsIn(range: DayRange): Promise<BodySignals[]>;
  /** Each scored day's wear, from its Strain column alone (the streak reads years of days: parsing all 14 columns of each would be most of the time). */
  wearDaysIn(range: DayRange): Promise<WearDay[]>;
  putScores(row: ScoreRow): Promise<void>;
  getSeries(day: string, kind: SeriesKind): Promise<(number | null)[] | null>;
  /** An empty `data` removes the series (a day with no Energy Bank curve), so getSeries returns null for it. */
  putSeries(day: string, kind: SeriesKind, data: (number | null)[]): Promise<void>;

  // Journal behaviours (Halo's `journal_tags`: what the check-in asks about)
  /** Every tag, hidden ones included, in check-in order: position, then insertion order. */
  journalTags(): Promise<JournalTagRow[]>;
  /** Inserts each row whose tag is new, after every existing one in insertion order; existing tags are left alone. Returns the tags inserted. */
  insertJournalTags(rows: JournalTagRow[]): Promise<string[]>;
  /** Sets `hidden` and/or `position` on existing tags, in one transaction; unknown tags are skipped. */
  updateJournalTags(changes: JournalTagChange[]): Promise<void>;

  // Entries logged in Halo (Halo's `logged_entries`). Kept on the phone only: nothing is written to Health Connect.
  // Entries the sync brings from Health Connect (water, food and cycle logs made in Fitbit) sit in the same table with
  // `source: "health_connect"`, read-only: Halo never deletes them one by one, and never writes them back.
  addLoggedEntries(rows: LoggedEntryRow[]): Promise<void>;
  /** Entries of every source with ts >= fromTs, newest first (ts, then createdAt, descending), at most `limit`. */
  /** Newest first from `fromTs`; `toTs` (exclusive) bounds it above, so one old day reads whole however much came after. */
  loggedEntries(fromTs: number, limit?: number, toTs?: number): Promise<LoggedEntryRow[]>;
  /** One logged entry by its id, however old and however many came after it; null when it is gone. */
  loggedEntry(id: string): Promise<LoggedEntryRow | null>;
  /** Deletes one entry; returns it, or null when there was none. */
  deleteLoggedEntry(id: string): Promise<LoggedEntryRow | null>;
  /**
   * Replaces the Health Connect entries of the days in `range` with `rows` (each stored as `source: "health_connect"`,
   * whatever it says): what the source no longer has disappears. Rows outside the range are upserted by id.
   */
  replaceExternalEntries(range: DayRange, rows: LoggedEntryRow[]): Promise<void>;

  // Reports (Halo's `reports` table: one ISO-week or month summary per period, rebuilt by every stage-2 run)
  getReports(): Promise<ReportRow[]>;
  /** Replaces the whole set: periods not in `rows` are dropped. */
  putReports(rows: ReportRow[]): Promise<void>;

  // Activity Cost (mobile): what each kind of workout costs next-morning Recovery, over all history; one row, rebuilt
  // by stage 2, null before its first run.
  getActivityCost(): Promise<ActivityCostResult | null>;
  putActivityCost(data: ActivityCostResult): Promise<void>;

  /** Drops every row (settings › disconnect, or switching demo ↔ Health Connect). */
  clearAll(): Promise<void>;
}

export type SeriesKind = "hr" | "still_hr" | "load" | "stress" | "energy_bank";

/** Mirrors Halo's journal_tags: a behaviour the check-in can ask about. Defaults are never removed, only hidden. */
export type JournalTagRow = { tag: string; label: string; isDefault: boolean; hidden: boolean; position: number };
export type JournalTagChange = { tag: string; hidden?: boolean; position?: number };

/** Where a logged entry was made: in Halo's Journal, or in another app (Fitbit) and read from Health Connect. */
export type EntrySource = "pulse" | "health_connect";

/**
 * Mirrors Halo's logged_entries minus `google_name` (nothing leaves the phone). `type` is a LogType
 * (src/queries/_lib.ts); `data` is that type's LogData (src/queries/log.ts), stored as JSON.
 */
export type LoggedEntryRow = { id: string; type: string; ts: number; day: string; data: unknown; createdAt: number; source: EntrySource };

/** Mirrors Halo's reports: `period` is `2026-W40` or `2026-10`. */
export type ReportRow = { period: string; data: Report };

/** Mirrors Halo's daily_scores: stage-1 and stage-2 outputs for one day, typed by the pipeline's own types. */
/** A day's body signals for the headache pattern: minutes short of the sleep need, and high-stress minutes. */
export type BodySignals = { day: string; shortMin: number | null; highStressMin: number | null };

/** A day's wear, for the streak: how many heart-rate readings it has, and how many minutes they cover. */
export type WearDay = { day: string; hrCount: number; hrMinutes: number };

export type ScoreRow = {
  day: string;
  scoringVersion: number;
  /** Stage 1. */
  strain: Stage1Day | null;
  activities: Stage1Activity[] | null;
  sessionRhrBpm: number | null;
  /** Stage 1 (mobile): stretches of elevated HR with no workout recorded, shown only; absent on rows stored before it. */
  detected?: DetectedActivity[] | null;
  /** Stage 2, keyed like Halo's daily_scores columns; every column is null until stage 2 has run for the day. */
  recovery: Stage2Row["recovery"] | null;
  sleep: Stage2Row["sleep"] | null;
  training_load: Stage2Row["training_load"] | null;
  strain_target: Stage2Row["strain_target"] | null;
  sleep_planner: Stage2Row["sleep_planner"] | null;
  energy_bank: Stage2Row["energy_bank"] | null;
  stress: Stage2Row["stress"] | null;
  health_monitor: Stage2Row["health_monitor"] | null;
  healthspan: Stage2Row["healthspan"] | null;
  fitness: Stage2Row["fitness"] | null;
  journal_impact: Stage2Row["journal_impact"] | null;
  /** Version 19; absent on rows stored before. */
  hrv_status?: Stage2Row["hrv_status"] | null;
  training?: Stage2Row["training"] | null;
};
