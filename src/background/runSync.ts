// The sync + scoring run as one function with no React in it, so the background task (task.ts) and the app
// (src/state/app.tsx's run()) do the same thing: take the run lock (lock.ts), import from the source (Health Connect,
// or the Google Health API with a silent Google sign-in), score, then send the alerts that are due (alerts.ts). Within
// one JavaScript runtime a second call joins the first; across runtimes the lock keeps the two apart.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { openStore } from "@/data/db";
import type { Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { googleToken } from "@/google/auth";
import { syncGoogleHeartRate } from "@/google/hrSupplement";
import { hasGoogleSpo2, syncGoogleSpo2 } from "@/google/spo2";
import { syncGoogle } from "@/google/sync";
import { syncHealthConnect } from "@/health/sync";
import { notifyHeadache } from "@/weather/notify";
import { resolvePlace } from "@/weather/place";
import { syncWeather } from "@/weather/sync";
import { localDay } from "@/lib/time";
import { sendAfterSync } from "@/mcp/connector";
import { runPipeline } from "@/pipeline";
import { timed } from "@/lib/perf";
import { setForeground } from "@/lib/yield";
import { notifyAfterRun } from "./alerts";
import { patternsAfterRun } from "./patterns";
import { beatingProgress, releaseLock, takeLock, waitForLock, type RunOwner } from "./lock";
import { clearStamp, readStamp, stampKey, unchanged, userDataSignature, writeStamp } from "./quietSync";

export type Source = "health_connect" | "google" | "demo";

export type RunSyncOptions = {
  timeZone: string;
  owner: RunOwner;
  onProgress?: (step: string, done: number, total: number) => void;
  /** Wait for the other owner's run to end instead of skipping (the app does; the task's window is short). */
  waitIfLocked?: boolean;
  /** Skip the rescore when the import brought nothing new (quietSync.ts). The app's automatic syncs only. */
  skipIfUnchanged?: boolean;
};

export type RunSyncResult = {
  ran: boolean;
  /** Why it did not run. */
  skipped?: string;
  /** Sync hints (permission_missing:<Type>, …), never errors. */
  warnings: string[];
  /** It ran, the import brought nothing new, and the scores on disk were kept as they were: nothing to redraw. */
  unchanged?: boolean;
};

/**
 * When a run last finished scoring, in epoch ms, written by whichever runtime ran it. The import stamps its own time
 * before the scoring starts, so that alone cannot say the day on disk is scored; and a background run inside the
 * app's own process finishes without the app's screens hearing of it. The app reads this for both.
 */
const SCORED_KEY = "pulse.sync.scoredAt";
export async function readScoredAt(): Promise<number> {
  const raw = await AsyncStorage.getItem(SCORED_KEY).catch(() => null);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) ? n : 0;
}

/**
 * How long the app waits for a live background run before giving up and using what is on disk. A dead one is not
 * waited on at all: its lock goes stale (lock.ts) and the wait ends with it.
 */
export const WAIT_FOR_TASK_MS = 10 * 60_000;

let inflight: Promise<RunSyncResult> | null = null;
/** True while a run is in flight in this runtime. */
export const isRunning = () => inflight !== null;

let watching = false;
/** The app's UI is up (AppProvider called markUiRuntime): this runtime has a screen, it is not a headless task. */
let ui = false;
/**
 * Marks this runtime as the app's (not the background task's). Right after launch AppState is still "unknown", which
 * counted as background, so the launch sync, the one that matters most, ran unsliced (blocks of 200-250 ms on the
 * phone, 2026-10-09). With a UI, an unknown state is the foreground.
 */
export function markUiRuntime() {
  ui = true;
  if (watching && AppState.currentState !== "background" && AppState.currentState !== "inactive") setForeground(true);
}
const onScreen = (s: string) => s === "active" || (ui && s !== "background" && s !== "inactive");
/**
 * The sync and the pipeline slice their long loops while the app is on screen (src/lib/yield.ts) and run straight
 * through otherwise: Android stops JS timers in the background and a headless task never starts them, so a yield there
 * would never return. AppState tells which, in the app and in the task alike.
 */
function watchForeground() {
  if (watching) return;
  watching = true;
  setForeground(onScreen(AppState.currentState));
  AppState.addEventListener("change", (next) => setForeground(onScreen(next)));
}

/**
 * Serialised: a second call while one runs returns the same promise. Throws what the sync or pipeline threw.
 * The network extras after a run (weather, the Claude connector, the Coach's patterns) are not part of it: the next
 * sync must never wait behind them. A headless task can't time out a stalled request, and when the task ran in the
 * app's own runtime a hung extra kept every later sync from the app joined to it, with Health Connect's new data unread.
 * The task still waits for them (its process may end once it returns); the app lets them finish on their own.
 */
export function runSync(store: Store, profile: Profile, source: Source, opts: RunSyncOptions): Promise<RunSyncResult> {
  watchForeground();
  if (inflight) return inflight;
  let extras: Promise<unknown> = Promise.resolve();
  const job = run(store, profile, source, opts, (p) => {
    extras = p;
  }).finally(() => {
    inflight = null;
  });
  inflight = job;
  if (opts.owner !== "task") return job;
  return job.then(async (r) => {
    await extras.catch(() => {});
    return r;
  });
}

async function run(store: Store, profile: Profile, source: Source, opts: RunSyncOptions, after: (extras: Promise<unknown>) => void): Promise<RunSyncResult> {
  let lock = await takeLock(opts.owner);
  if (!lock.taken && opts.waitIfLocked && (await waitForLock(opts.owner, WAIT_FOR_TASK_MS))) lock = await takeLock(opts.owner);
  if (!lock.taken) return { ran: false, skipped: `${lock.holder === "app" ? "the app" : "the background task"} is syncing`, warnings: [] };
  const warnings: string[] = [];
  let scored = false;
  /** The stamp this run's scores will carry, when its import gave a fingerprint (quietSync.ts). */
  let nextStamp: string | null = null;
  // The scoring reads its zone off the profile and the import is given one: they are made the same here, so the days
  // the pipeline scores are the days the import wrote. (They differed after travel: the profile kept the zone Halo
  // was set up in.)
  if (profile.timeZone !== opts.timeZone) {
    profile = { ...profile, timeZone: opts.timeZone };
    await store.setProfile(profile).catch(() => {});
  }
  // The caller's own listener is handed over before `opts` is replaced: read off `opts` inside the wrapper it would
  // be the wrapper itself, calling itself until the stack ran out (v1.26.67 failed every sync that way).
  const onProgress = beatingProgress(opts.owner, opts.onProgress);
  opts = { ...opts, onProgress };
  const today = () => localDay(Date.now() / 1000, opts.timeZone);
  try {
    if (source === "health_connect") {
      // Read before the import: a day marked by anything else (an edit, the live heart rate) means new data.
      const dirtyBefore = await store.intradayDirty();
      const r = await timed(`sync-health-connect (${opts.owner})`, () => syncHealthConnect(store, { timeZone: opts.timeZone, onProgress: opts.onProgress }));
      warnings.push(...(r.warnings ?? []));
      // Google's SpO2 and heart rate write too, with no fingerprint: with them connected, every sync rescores.
      const spo2 = await hasGoogleSpo2();
      const key = !spo2 && r.fingerprint ? stampKey({ fingerprint: r.fingerprint, userData: await userDataSignature(store, profile), today: today() }) : null;
      if (key && opts.skipIfUnchanged && unchanged(await readStamp(), key, dirtyBefore) && (await store.getScores(today()))) {
        await writeStamp({ key, leftDirty: [...new Set([...dirtyBefore, ...(r.marked ?? [])])] });
        scored = true;
        await AsyncStorage.setItem(SCORED_KEY, String(Date.now())).catch(() => {});
        await releaseLock(opts.owner);
        return { ran: true, unchanged: true, warnings };
      }
      // Forgotten until this run's scores are on disk: a run that dies in the pipeline must not leave a stamp behind.
      await clearStamp();
      if (key) nextStamp = key;
      if (spo2) {
        opts.onProgress?.("read:BloodOxygen", 0, 1);
        warnings.push(...(await syncGoogleSpo2(store, { timeZone: opts.timeZone, token: googleToken })).warnings);
        // The same grant reads heart rate: Google's 1-second samples replace Health Connect's where it has them.
        opts.onProgress?.("read:HeartRate", 0, 1);
        warnings.push(...(await syncGoogleHeartRate(store, { timeZone: opts.timeZone, token: googleToken })).warnings);
      }
    } else {
      await clearStamp();
    }
    if (source === "google") {
      const r = await syncGoogle(store, { timeZone: opts.timeZone, token: googleToken, onProgress: opts.onProgress });
      warnings.push(...r.warnings);
    }
    await timed(`pipeline (${opts.owner})`, () => runPipeline(store, profile, { today: today(), onProgress: opts.onProgress }));
    scored = true;
    if (nextStamp) await writeStamp({ key: nextStamp, leftDirty: [] });
    await AsyncStorage.setItem(SCORED_KEY, String(Date.now())).catch(() => {});
    // The scores are on disk: the lock goes now, before the network extras. A weather request that never answers
    // (no timer can cut it short in a headless task) used to hold the lock, and the app behind it, until it went stale.
    await releaseLock(opts.owner);
    return { ran: true, warnings };
  } finally {
    await releaseLock(opts.owner);
    await notifyAfterRun(store, opts.timeZone);
    if (scored) {
      const app = opts.owner === "app";
      const p = profile;
      after(
        Promise.allSettled([
          // Headache risk's weather: only the app may read a fresh location; the background task reuses the last one.
          source !== "demo" ? syncWeather({ place: () => resolvePlace(app) }).then(() => notifyHeadache(opts.timeZone)) : null,
          // The Claude connector, when set up.
          sendAfterSync(store, p, opts.timeZone),
          // The Coach's patterns: the look runs in the app only; the task may still send what the last look found.
          patternsAfterRun(store, p, opts.timeZone, app),
          // Medicine reminders are set ten days ahead; keep them topped up.
          import("./medReminders").then((m) => m.topUpMedReminders()),
        ]),
      );
    }
  }
}

// The Store for a run outside the app

let appStore: Store | null = null;
/** The app registers its open Store so a task that fires in the same runtime reuses the connection. */
export function registerAppStore(store: Store | null): void {
  appStore = store;
}

let ownStore: Promise<Store> | null = null;
/** The app's Store when it is up in this runtime, else one opened once for the task (a headless launch has no app). */
export function backgroundStore(): Promise<Store> {
  if (appStore) return Promise.resolve(appStore);
  ownStore ??= openStore();
  return ownStore;
}
