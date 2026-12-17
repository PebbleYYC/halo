// App-wide state: the store, the profile, where data comes from (Health Connect, a Google account through the Google
// Health API, or the demo generator), the sync + scoring run, and the query context screens read with. One provider at
// the root; screens use the hooks.
import { clearWeather } from "@/weather/sync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { perf } from "@/lib/perf";
import { setSyncing } from "@/lib/rebuilding";
import { rearmBackgroundSync } from "@/background/task";
import { replanCheckIn } from "@/background/checkIn";
import * as React from "react";
import { AppState as RNAppState, InteractionManager } from "react-native";
// Background sync and notifications (src/background): the run body shared with the WorkManager task, the task's
// registration at boot, and the tapped-notification → screen hook.
import { useNotificationDeepLinks } from "@/background/links";
import { markUiRuntime, readScoredAt, registerAppStore, runSync } from "@/background/runSync";
import { clearStamp } from "@/background/quietSync";
import { startBackground } from "@/background/startup";
import { openStore } from "@/data/db";
import { runOneTimeCleanups } from "@/data/cleanups";
import { seedDemo } from "@/data/seed";
import type { Store } from "@/data/store";
import type { HrSample, Profile, SyncState } from "@/data/types";
import { connectGoogleAccount, connectSpo2Account, disconnectGoogleAccount, forgetGoogleToken, googleConnection, googleToken } from "@/google/auth";
import { pullGoogleHeartRate } from "@/google/live";
import { clearConnection, forgetGoogleSync, type GoogleConnection } from "@/google/state";
import { askPermissions, availability, permissionState, type Availability } from "@/health/connect";
import { refreshRecentHeartRate } from "@/health/live";
import { forgetChanges } from "@/health/sync";
import { toSignInError, type GoogleSignInError } from "../../modules/pulse-google/errors";
import { deviceTimeZone, localDay } from "@/lib/time";
import { wakeDay } from "@/lib/wakeDay";
import { unitsKey } from "@/lib/units";
import type { QueryCtx } from "@/queries/ctx";
import { useAfterTransition } from "@/ui/components/AfterTransition";
// Live heart rate over Bluetooth (display-only; never written to the Store), available to every screen.
import { OPEN_SYNC_S, syncedRecently } from "./launchSync";
import { LiveBleProvider } from "./liveBle";
// The person's display units (Settings › Units), part of the query context and the view-model cache's stamp.
import { useUnits } from "./units";

export type Source = "health_connect" | "google" | "demo";
export type Status = "booting" | "needs_profile" | "needs_permissions" | "syncing" | "ready" | "error";
export type Progress = { step: string; done: number; total: number };

/**
 * The "current heart rate": the newest sample Health Connect holds (or the demo wrote), refreshed by the foreground
 * ticker without a scoring run: as live as the Google Health sync. (The band's own beat-by-beat reading, when it
 * shares heart rate over Bluetooth, is LiveBleProvider's, display-only.)
 */
export type LiveHr = {
  /** Unix seconds and bpm of the newest reading; null before the first sync or with no heart rate at all. */
  latest: { ts: number; bpm: number } | null;
  /** The 30 minutes of samples ending at `latest`, ascending (the Home card's sparkline). */
  recent: HrSample[];
  /** Epoch ms of the last completed refresh; null before the first. */
  updatedAt: number | null;
  refreshing: boolean;
  /** Why the last refresh could not read Health Connect (permission, availability, a read error), or null. */
  error: string | null;
};
const EMPTY_LIVE: LiveHr = { latest: null, recent: [], updatedAt: null, refreshing: false, error: null };
/** The ticker's cadence while the app is in the foreground. */
const LIVE_EVERY_MS = 60_000;

type State = {
  status: Status;
  source: Source | null;
  profile: Profile | null;
  sync: SyncState;
  progress: Progress | null;
  error: string | null;
  availability: Availability | null;
  /** Bumped after every scoring run so hooks refetch. */
  dataVersion: number;
  liveHr: LiveHr;
  /** Bumped when a live refresh brings new samples, so a screen reading today's heart rate can refetch (not part of the query ctx: only that screen pays). */
  liveVersion: number;
  /** The last completed sync's hints (e.g. "no_fitbit_records"), so Settings can explain an empty Halo. */
  syncWarnings: string[];
  /** The connected Google account (the Google Health API source), or null. */
  google: GoogleConnection | null;
};

type Actions = {
  /** Saves the profile; with no source chosen yet the flow moves on to choosing one. */
  saveProfile(p: Profile): Promise<void>;
  /** Generated data for a shared demo person; no Health Connect needed. */
  useDemo(): Promise<void>;
  /** Shows the Health Connect permission sheet, then imports and scores. */
  connectHealth(): Promise<void>;
  /**
   * Google's account picker and consent screen, then the Google Health API import and scoring. Resolves null once
   * connected, or the typed sign-in failure (not configured, cancelled, no Play services, scope not granted…).
   */
  connectGoogle(): Promise<GoogleSignInError | null>;
  /** Health Connect stays the source; a Google account fills in the SpO2 it lacks. Resolves null once connected. */
  connectGoogleSpo2(): Promise<GoogleSignInError | null>;
  /**
   * Revokes Halo's access to the Google account and forgets it; what was imported stays on the phone. With Google as
   * the source, the source is cleared too (the data-source choice opens). Resolves whether Google confirmed.
   */
  disconnectGoogle(): Promise<{ revoked: boolean }>;
  /** Re-imports recent days and rescores. No-op while a run is in flight. */
  refresh(): Promise<void>;
  /** Re-reads the whole history window from Health Connect (for data an app shared late), then rescores. */
  reimport(): Promise<void>;
  /** Drops every row and setting. */
  reset(): Promise<void>;
  /** Re-reads the last few minutes of heart rate (Health Connect) or the newest stored sample (demo). Cheap; no scoring run. */
  refreshLiveHr(): Promise<void>;
  /**
   * Logged data the screens add up as they read (food, water) changed: every screen reads again, with no sync or
   * scoring run (neither reads them).
   */
  dataChanged(): void;
};

const SOURCE_KEY = "pulse.source";
const OWN_PROFILE_KEY = "pulse.ownProfile";
/** Where the Store's imported rows came from: "health_connect", or "google:<email>" for a Google account. */
const IMPORTED_KEY = "pulse.importedFrom";
const EMPTY_SYNC: SyncState = { lastSyncTs: null, firstDay: null, lastError: null };

/**
 * Before importing from `next` ("health_connect" or "google:<email>"): drops what another source (or another Google
 * account) imported, rows, samples and scores, so the same night never sits there twice, and both importers' cursors,
 * so the new one reads its whole history window. The profile, the journal and Halo's own logs stay. `current` is
 * where the rows came from on an install from before IMPORTED_KEY.
 */
async function claimImports(st: Store, next: string, current: string | null): Promise<void> {
  const prev = (await AsyncStorage.getItem(IMPORTED_KEY).catch(() => null)) ?? current;
  if (prev !== null && prev !== next) {
    await st.clearImported({ from: "0000-01-01", to: "9999-12-31" }, 0, 2 ** 31);
    await st.setSyncState(EMPTY_SYNC);
    await forgetChanges();
    await forgetGoogleSync();
  }
  await AsyncStorage.setItem(IMPORTED_KEY, next);
}

/** The import identity of a Google account; an account whose email Google didn't give counts as the last one. */
const googleIdentity = (email: string | null, prev: string | null) => (email ? `google:${email}` : prev?.startsWith("google:") ? prev : "google:");

/**
 * Three contexts, so a change reaches only who needs it: the app (status, source, profile, scores' version… plus the
 * actions, stable for the app's life), the live heart rate (a refresh every minute) and the sync's progress (many
 * updates a run). Before, one value carried all three and was rebuilt on every render, so every screen re-rendered
 * on each live tick and progress step, which kept the JS thread busy while a sync ran.
 */
type MainState = Omit<State, "liveHr" | "liveVersion" | "progress">;
type AppValue = MainState & {
  store: Store | null;
  timeZone: string;
  /** Today as the screens show it: the wake day (src/lib/wakeDay.ts). */
  today: string;
  /** The clock's day, which runs ahead of `today` between midnight and waking. */
  civilToday: string;
  /** False until the last night is read: the queries wait, so the first screen opens on the right day. */
  dayKnown: boolean;
} & Actions;
const Ctx = React.createContext<AppValue | null>(null);
type LiveValue = { liveHr: LiveHr; liveVersion: number; refreshLiveHr(): Promise<void> };
const LiveCtx = React.createContext<LiveValue | null>(null);
const ProgressCtx = React.createContext<Progress | null>(null);

export { deviceTimeZone };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = React.useState<Store | null>(null);
  const [state, set] = React.useState<State>({
    status: "booting",
    source: null,
    profile: null,
    sync: EMPTY_SYNC,
    progress: null,
    error: null,
    availability: null,
    dataVersion: 0,
    liveHr: EMPTY_LIVE,
    liveVersion: 0,
    syncWarnings: [],
    google: null,
  });
  const running = React.useRef<Promise<void> | null>(null);
  /** The run in flight is an automatic one that may skip its rescore. */
  const runningQuiet = React.useRef(false);
  /** The newest finished scoring run these screens have been drawn from (runSync.ts readScoredAt). */
  const seenScored = React.useRef(0);
  /** A live refresh in flight: the ticker and a tap never stack reads. */
  const liveBusy = React.useRef(false);
  // Read again whenever the app comes back to the foreground: after a flight the days, the clock times and "today"
  // follow the phone without a restart.
  const [timeZone, setTimeZone] = React.useState(deviceTimeZone);
  // What a sync reads at the moment it runs. Held in a ref so that the run and the boot below are not rebuilt by a
  // zone change: the boot used to run again on one, opening the database a second time.
  const zone = React.useRef(timeZone);
  /** The zone the data on screen was last synced in: the launch's, until a sync runs in another. */
  const lastRunZone = React.useRef(timeZone);
  React.useEffect(() => {
    const sub = RNAppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      // The ref first: the resume listener further down may start a sync in this same event, before any render.
      const tz = deviceTimeZone();
      zone.current = tz;
      setTimeZone((prev) => (prev === tz ? prev : tz));
    });
    return () => sub.remove();
  }, []);
  React.useEffect(() => {
    zone.current = timeZone;
  }, [timeZone]);
  // Reading the clock is the point: the midnight timer above re-renders when the day turns.
  // eslint-disable-next-line react-hooks/purity
  const nowS = Date.now() / 1000;
  /** The clock's day: imports and scoring follow it. */
  const civilToday = localDay(nowS, timeZone);
  // The newest main sleep's wake day, read after each scoring run; undefined until first read (the screens wait for it,
  // so a late-night launch doesn't open on the new, empty day and then jump back).
  const [lastMainDay, setLastMainDay] = React.useState<string | null | undefined>(undefined);
  /** Today for the screens: it turns over when you wake (src/lib/wakeDay.ts), not at midnight. */
  const today = wakeDay(nowS, timeZone, lastMainDay ?? null);
  // A tapped notification opens its screen once the navigator exists (src/background/links.ts).
  useNotificationDeepLinks();

  const patch = (p: Partial<State>) => set((s) => ({ ...s, ...p }));

  /**
   * Import (when the source is Health Connect) and score. Serialised: a second call joins the first. `quiet`: an
   * automatic sync, which keeps the scores and screens as they are when nothing new came in (src/background/quietSync.ts).
   * Any other call that finds a quiet one running waits for it and then rescores, so an edit is never left unscored.
   */
  const run = React.useCallback((st: Store, profile: Profile, source: Source, quiet = false): Promise<void> => {
    const start = async (quiet: boolean): Promise<void> => {
      if (running.current) {
        if (quiet || !runningQuiet.current) return running.current;
        return running.current.then(() => start(false));
      }
      runningQuiet.current = quiet;
      const job = (async () => {
        setSyncing(true);
        lastRunZone.current = zone.current;
        patch({ status: "syncing", error: null });
        try {
          // The sync + pipeline body is src/background/runSync.ts, shared with the background task. It takes the
          // cross-runtime run lock and sends the alerts that are due; when the task holds the lock, the app waits for
          // that run to end and then shows its scores.
          const r = await runSync(st, profile, source, {
            timeZone: zone.current,
            owner: "app",
            waitIfLocked: true,
            skipIfUnchanged: quiet,
            onProgress: (step, done, total) => patch({ progress: { step, done, total } }),
          });
          if (r.warnings.length) console.log("[sync]", r.warnings.join("; "));
          if (!r.ran) console.log("[run] skipped:", r.skipped);
          const sync = await st.getSyncState();
          seenScored.current = await readScoredAt();
          setSyncing(false);
          // A transition: the new scoring run re-renders every open screen, and React now does that in slices with
          // taps let in between instead of one long block.
          // Nothing new: the same scores, so the screens keep what they drew (no new dataVersion).
          React.startTransition(() => {
            set((s) => ({ ...s, status: "ready", progress: null, sync, dataVersion: r.unchanged ? s.dataVersion : s.dataVersion + 1, syncWarnings: r.ran ? r.warnings : s.syncWarnings }));
          });
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          console.warn("[run]", message);
          const sync = await st.getSyncState().catch(() => EMPTY_SYNC);
          setSyncing(false);
          // Scores from the last good run are still on disk, so stay usable and show the error.
          set((s) => ({ ...s, status: s.dataVersion > 0 || sync.lastSyncTs ? "ready" : "error", error: message, progress: null, sync }));
        } finally {
          setSyncing(false);
          running.current = null;
          runningQuiet.current = false;
        }
      })();
      running.current = job;
      return job;
    };
    return start(quiet);
  }, []);

  // Boot: open the store, read what's saved, decide the first screen.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await openStore();
        // The background task reuses this connection when it fires while the app is up; the task registration and
        // the check-in reminder are made to match the saved settings (src/background/startup.ts).
        registerAppStore(st);
        // This runtime has a screen: its syncs slice their work so taps and frames get through (src/lib/yield.ts).
        markUiRuntime();
        void startBackground();
        // Once per install: merge the L-theanine and magnesium variants into one medicine (src/data/cleanups.ts).
        const cleaned = await runOneTimeCleanups(st);
        const [profile, source, sync, avail, google] = await Promise.all([
          st.getProfile(),
          AsyncStorage.getItem(SOURCE_KEY).catch(() => null) as Promise<Source | null>,
          st.getSyncState(),
          availability().catch((): Availability => "unavailable"),
          googleConnection().catch(() => null),
        ]);
        if (cancelled) return;
        setStore(st);
        patch({ profile, source, sync, availability: avail, google });
        if (!profile) return patch({ status: "needs_profile" });
        if (!source) return patch({ status: "needs_permissions" });
        if (source === "health_connect") {
          const perms = await permissionState().catch(() => null);
          if (!perms || perms.granted.length === 0) return patch({ status: "needs_permissions" });
        }
        // Google's grant lives in Play services; with no account saved there is nothing to sync from.
        if (source === "google" && !google) return patch({ status: "needs_permissions" });
        // Show the last scores at once; refresh in the background.
        const hasScores = !!sync.lastSyncTs || source === "demo";
        patch({ status: hasScores ? "ready" : "syncing" });
        if (!hasScores) {
          void run(st, profile, source);
        } else if (source !== "demo" && !cleaned && syncedRecently(sync.lastSyncTs, zone.current) && (seenScored.current = await readScoredAt()) >= (sync.lastSyncTs ?? 0) * 1000) {
          // (And scored since: the import stamps its time before the scoring run, so a background run that died in
          // between left the new night unscored, and skipping here would leave it that way.)
          // Synced minutes ago (by the app or the background task) and still the same day: the saved scores are
          // current, and skipping the import and rescore keeps the first seconds free for taps and scrolling.
          perf("launch-sync", "skipped", `${Math.round(Date.now() / 1000 - (sync.lastSyncTs ?? 0))}s since the last`);
        } else {
          // The first screen draws first: the launch sync (an import and a rescore, heavy on the JS thread, and then
          // every open screen recomputing) waits until the opening frames are done, so the first seconds stay smooth.
          InteractionManager.runAfterInteractions(() => {
            setTimeout(() => {
              if (!cancelled) void run(st, profile, source, true);
            }, 1200);
          });
        }
      } catch (e) {
        if (!cancelled) patch({ status: "error", error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [run]);

  // The phone changed zone (a flight): the days are imported and scored again in the new one. Judged against the zone
  // the last sync actually ran in, once nothing is running: a sync already under way in the old zone (the resume
  // one, usually) is followed by one in the new.
  React.useEffect(() => {
    if (state.status !== "ready" || !store || !state.profile || !state.source) return;
    if (lastRunZone.current === timeZone) return;
    void run(store, state.profile, state.source);
  }, [timeZone, store, state.profile, state.source, state.status, run]);

  // Coming back to the foreground re-imports unless the last import is under two minutes old (Health Connect gets new
  // data while the app sleeps, and Fitbit writes it there every few minutes).
  const lastSync = React.useRef<number | null>(null);
  React.useEffect(() => {
    lastSync.current = state.sync.lastSyncTs;
  }, [state.sync.lastSyncTs]);
  React.useEffect(() => {
    let backgroundAt: number | null = null;
    const sub = RNAppState.addEventListener("change", (next) => {
      if (next !== "active") {
        // Leaving the screen: the background worker goes back on Android's schedule, so a chain that a killed or
        // failed run broke is mended every time Halo is put away, not only when its process next starts.
        if (next === "background" && backgroundAt === null) {
          void rearmBackgroundSync();
          // A check-in made anywhere in Halo: that day's reminder goes.
          void replanCheckIn();
        }
        backgroundAt ??= Date.now();
        return;
      }
      const wasAway = backgroundAt !== null;
      backgroundAt = null;
      if (wasAway && store && state.profile && state.source && !syncedRecently(lastSync.current, zone.current)) return void run(store, state.profile, state.source, true);
      // Back sooner than that: no sync of our own, but the background task may have scored new data meanwhile (inside
      // this very process, without the screens hearing of it). If it has, every screen reads again.
      const st = store;
      if (!st || running.current) return;
      void readScoredAt().then(async (at) => {
        if (at <= seenScored.current) return;
        seenScored.current = at;
        const sync = await st.getSyncState().catch(() => null);
        if (sync) React.startTransition(() => set((s) => ({ ...s, sync, dataVersion: s.dataVersion + 1 })));
      });
    });
    return () => sub.remove();
  }, [store, state.profile, state.source, run]);

  // Midnight with the app open: `today` moves on (the live ticker re-renders this every minute), and the new day has
  // no scores until something runs. So the day turning over is itself a reason to import and score.
  const scoredDay = React.useRef(civilToday);
  React.useEffect(() => {
    if (scoredDay.current === civilToday) return;
    scoredDay.current = civilToday;
    if (store && state.profile && state.source && state.status === "ready") void run(store, state.profile, state.source);
  }, [civilToday, store, state.profile, state.source, state.status, run]);
  // Which night was last slept, for the wake day: read again after every scoring run and when the clock's day turns.
  React.useEffect(() => {
    if (!store) return;
    let live = true;
    void store
      .allSessions()
      .then((all) => {
        let last: string | null = null;
        for (const x of all) if (x.isMain && (last === null || x.day > last)) last = x.day;
        if (live) setLastMainDay(last);
      })
      .catch(() => live && setLastMainDay(null));
    return () => {
      live = false;
    };
  }, [store, state.dataVersion, civilToday]);

  // Open and on screen: an import older than five minutes is redone, so new data shows without leaving the app.
  React.useEffect(() => {
    if (!store || !state.profile || !state.source || state.source === "demo" || state.status !== "ready") return;
    const id = setInterval(() => {
      if (RNAppState.currentState !== "active" || running.current) return;
      if (lastSync.current != null && Date.now() / 1000 - lastSync.current < OPEN_SYNC_S) return;
      void run(store, state.profile!, state.source!, true);
    }, 60_000);
    return () => clearInterval(id);
  }, [store, state.profile, state.source, state.status, run]);

  /**
   * The live reading: one short Health Connect read (the Store alone in demo), no scoring run. Skipped while a full
   * run is importing (it reads the same days) or while a previous live read is still in flight. Never throws.
   */
  const refreshLiveHr = React.useCallback(async () => {
    const source = state.source;
    if (!store || !source || running.current || liveBusy.current) return;
    liveBusy.current = true;
    set((s) => ({ ...s, liveHr: { ...s.liveHr, refreshing: true } }));
    try {
      const t0 = Date.now();
      const r = await refreshRecentHeartRate(store, {
        source,
        timeZone,
        pullGoogle: (st, tz) => pullGoogleHeartRate(st, { token: googleToken, timeZone: tz }),
      });
      perf("live-hr", `${Date.now() - t0}ms`, `+${r.added}`);
      set((s) => {
        const moved = r.added > 0 || r.latest?.ts !== s.liveHr.latest?.ts || r.latest?.bpm !== s.liveHr.latest?.bpm;
        return {
          ...s,
          liveHr: { latest: r.latest, recent: r.samples, updatedAt: Date.now(), refreshing: false, error: r.error ?? null },
          liveVersion: moved ? s.liveVersion + 1 : s.liveVersion,
        };
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      set((s) => ({ ...s, liveHr: { ...s.liveHr, updatedAt: Date.now(), refreshing: false, error: message } }));
    } finally {
      liveBusy.current = false;
    }
  }, [store, state.source, timeZone]);

  // The foreground ticker: a live refresh at once, then every minute, while the app is active and ready (a full run
  // sets status "syncing", which tears this down until it ends; its "ready" plus the new dataVersion start it again,
  // so every run is followed by a live read). Backgrounded, the interval is cleared and nothing is read.
  React.useEffect(() => {
    if (!store || !state.source || state.status !== "ready") return;
    let id: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (id !== null) clearInterval(id);
      id = null;
    };
    const start = () => {
      stop();
      void refreshLiveHr();
      id = setInterval(() => void refreshLiveHr(), LIVE_EVERY_MS);
    };
    // currentState can still be unknown right after launch; only a known background state holds the ticker back.
    if (RNAppState.currentState !== "background" && RNAppState.currentState !== "inactive") start();
    const sub = RNAppState.addEventListener("change", (next) => (next === "active" ? start() : stop()));
    return () => {
      stop();
      sub.remove();
    };
  }, [store, state.source, state.status, state.dataVersion, refreshLiveHr]);

  const actions: Actions = {
    async saveProfile(p) {
      if (!store) return;
      await store.setProfile(p);
      patch({ profile: p, status: state.source ? "syncing" : "needs_permissions" });
      if (state.source) void run(store, p, state.source);
    },
    async useDemo() {
      if (!store) return;
      patch({ status: "syncing", progress: { step: "Generating demo data", done: 0, total: 1 } });
      // The demo data belongs to a demo person with their own profile; keep the person's own to restore later.
      if (state.profile && state.source !== "demo") await AsyncStorage.setItem(OWN_PROFILE_KEY, JSON.stringify(state.profile));
      await store.clearAll();
      // Nothing imported is left: the next real source reads its whole history window.
      await AsyncStorage.multiRemove([IMPORTED_KEY]).catch(() => {});
      await forgetGoogleSync();
      const profile = await seedDemo(store, { today, timeZone });
      await store.setProfile(profile);
      await AsyncStorage.setItem(SOURCE_KEY, "demo");
      // The demo person's reading replaces the own one once the run ends; until then show none.
      patch({ profile, source: "demo", liveHr: EMPTY_LIVE });
      await run(store, profile, "demo");
    },
    async connectHealth() {
      if (!store || !state.profile) return;
      const perms = await askPermissions();
      if (perms.granted.length === 0) {
        patch({ status: "needs_permissions", error: "Health Connect permissions were not granted." });
        return;
      }
      let profile = state.profile;
      if (state.source === "demo") {
        // Leaving demo: drop the demo person's rows and bring back the person's own profile.
        const own = await AsyncStorage.getItem(OWN_PROFILE_KEY).catch(() => null);
        if (own) profile = { ...(JSON.parse(own) as Profile), timeZone };
        await store.clearAll();
        await store.setProfile(profile);
      } else {
        // Leaving Google: its rows go, or each night would be there twice.
        await claimImports(store, "health_connect", state.source === "google" ? googleIdentity(state.google?.email ?? null, null) : state.source);
      }
      await AsyncStorage.setItem(IMPORTED_KEY, "health_connect");
      await AsyncStorage.setItem(SOURCE_KEY, "health_connect");
      patch({ profile, source: "health_connect", error: null, liveHr: EMPTY_LIVE });
      await run(store, profile, "health_connect");
    },
    async connectGoogle() {
      if (!store || !state.profile) return null;
      let connected: Awaited<ReturnType<typeof connectGoogleAccount>>;
      try {
        connected = await connectGoogleAccount();
      } catch (e) {
        return toSignInError(e);
      }
      let profile = state.profile;
      const prev = state.source === "google" ? googleIdentity(state.google?.email ?? null, null) : state.source === "health_connect" ? "health_connect" : null;
      if (state.source === "demo") {
        const own = await AsyncStorage.getItem(OWN_PROFILE_KEY).catch(() => null);
        if (own) profile = { ...(JSON.parse(own) as Profile), timeZone };
        await store.clearAll();
        await store.setProfile(profile);
        await forgetGoogleSync();
        await AsyncStorage.multiRemove([IMPORTED_KEY]).catch(() => {});
      }
      // Health Connect's rows (or another Google account's) go before Google's arrive.
      const stored = await AsyncStorage.getItem(IMPORTED_KEY).catch(() => null);
      await claimImports(store, googleIdentity(connected.connection.email, stored ?? prev), prev);
      await AsyncStorage.setItem(SOURCE_KEY, "google");
      patch({ profile, source: "google", error: null, liveHr: EMPTY_LIVE, google: connected.connection });
      await run(store, profile, "google");
      return null;
    },
    async connectGoogleSpo2() {
      if (!store || !state.profile || state.source !== "health_connect") return null;
      try {
        patch({ google: await connectSpo2Account() });
      } catch (e) {
        return toSignInError(e);
      }
      // A sync already running finishes first; the next one reads SpO2. Don't hold the button for either.
      if (state.status !== "syncing") void run(store, state.profile, "health_connect");
      return null;
    },
    async disconnectGoogle() {
      const r = await disconnectGoogleAccount();
      if (state.source === "google") {
        // The rows stay (and so do the cursors: the same account connected again carries on where it stopped).
        await AsyncStorage.multiRemove([SOURCE_KEY]).catch(() => {});
        set((s) => ({ ...s, source: null, google: null, status: "needs_permissions", error: null, liveHr: EMPTY_LIVE }));
      } else patch({ google: null });
      return r;
    },
    async refresh() {
      if (!store || !state.profile || !state.source) return;
      await run(store, state.profile, state.source);
    },
    async reimport() {
      if (!store || !state.profile || !state.source) return;
      if (state.source === "health_connect") await forgetChanges();
      // Google: every type backfills its whole history window again (rows are upserted, nothing is cleared first).
      if (state.source === "google") await forgetGoogleSync();
      await run(store, state.profile, state.source);
    },
    async reset() {
      if (!store) return;
      await store.clearAll();
      await clearStamp();
      await AsyncStorage.multiRemove([SOURCE_KEY, OWN_PROFILE_KEY, IMPORTED_KEY]);
      await forgetChanges();
      // The Google grant stays with Google (Disconnect revokes it); Halo forgets the account and its cursors.
      await forgetGoogleSync();
      await clearConnection();
      forgetGoogleToken();
      await clearWeather();
      set((s) => ({ ...s, status: "needs_profile", profile: null, source: null, sync: EMPTY_SYNC, error: null, dataVersion: s.dataVersion + 1, liveHr: EMPTY_LIVE, google: null }));
    },
    refreshLiveHr,
    dataChanged() {
      void clearStamp();
      set((s) => ({ ...s, dataVersion: s.dataVersion + 1 }));
    },
  };

  // The actions as stable functions calling the latest closures, so the app's value only changes with its state.
  const actionsRef = React.useRef(actions);
  React.useLayoutEffect(() => {
    actionsRef.current = actions;
  });
  const stable = React.useMemo<Actions>(
    () => ({
      saveProfile: (p) => actionsRef.current.saveProfile(p),
      useDemo: () => actionsRef.current.useDemo(),
      connectHealth: () => actionsRef.current.connectHealth(),
      connectGoogle: () => actionsRef.current.connectGoogle(),
      connectGoogleSpo2: () => actionsRef.current.connectGoogleSpo2(),
      disconnectGoogle: () => actionsRef.current.disconnectGoogle(),
      refresh: () => actionsRef.current.refresh(),
      reimport: () => actionsRef.current.reimport(),
      reset: () => actionsRef.current.reset(),
      refreshLiveHr: () => actionsRef.current.refreshLiveHr(),
      dataChanged: () => actionsRef.current.dataChanged(),
    }),
    [],
  );
  const st = state;
  const value = React.useMemo<AppValue>(
    () => ({
      status: st.status,
      source: st.source,
      profile: st.profile,
      sync: st.sync,
      error: st.error,
      availability: st.availability,
      dataVersion: st.dataVersion,
      syncWarnings: st.syncWarnings,
      google: st.google,
      ...stable,
      store,
      timeZone,
      today,
      civilToday,
      dayKnown: lastMainDay !== undefined,
    }),
    // Only these fields: the live heart rate and the sync's progress have their own contexts.
    [st.status, st.source, st.profile, st.sync, st.error, st.availability, st.dataVersion, st.syncWarnings, st.google, stable, store, timeZone, today, civilToday, lastMainDay],
  );
  const live = React.useMemo<LiveValue>(() => ({ liveHr: state.liveHr, liveVersion: state.liveVersion, refreshLiveHr: stable.refreshLiveHr }), [state.liveHr, state.liveVersion, stable]);

  return (
    <Ctx.Provider value={value}>
      <LiveCtx.Provider value={live}>
        <ProgressCtx.Provider value={state.progress}>
          <LiveBleProvider>{children}</LiveBleProvider>
        </ProgressCtx.Provider>
      </LiveCtx.Provider>
    </Ctx.Provider>
  );
}

export function useApp() {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

/** The live heart rate (refreshed every minute while the app is open); only its readers re-render on a tick. */
export function useLiveHr(): LiveValue {
  const v = React.useContext(LiveCtx);
  if (!v) throw new Error("useLiveHr outside AppProvider");
  return v;
}

/** The running sync's step and count, or null; only its readers re-render as it moves. */
export function useSyncProgress(): Progress | null {
  return React.useContext(ProgressCtx);
}

/**
 * The context the ported queries take, with the person's display units (Settings › Units). null until the store and
 * profile exist and the stored units are read, so no screen draws a metric number it would redraw a moment later.
 */
export function useQueryCtx(): QueryCtx | null {
  const a = useApp();
  const { units, ready } = useUnits();
  return React.useMemo(() => {
    if (!a.store || !a.profile || !ready || !a.dayKnown) return null;
    // `now` is stamped when the ctx is made (a new sync or day makes a new one); views read time from it, not the clock.
    // eslint-disable-next-line react-hooks/purity
    return { store: a.store, profile: a.profile, timeZone: a.timeZone, today: a.today, now: Math.floor(Date.now() / 1000), sync: a.sync, units };
    // dataVersion is part of the key so a new scoring run produces a new ctx and every useQuery refetches; a change of
    // units does the same (the view models convert as they are built).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.store, a.profile, a.timeZone, a.today, a.sync, a.dataVersion, units, ready, a.dayKnown]);
}

export type QueryResult<T> = { data: T | undefined; error: Error | null; loading: boolean };

// The view-model cache
// A keyed view model is worked out once per scoring run and shared: screens showing the same day reuse it (Today,
// Activity and Health all read the day's Home model), a screen opened again has its numbers at once, and Today warms
// the other tabs' models in the background (prefetchQuery). The stamp (scoring run, day, zone, units) retires an entry.
type CacheEntry = { stamp: string; promise: Promise<unknown> };
const queryCache = new Map<string, CacheEntry>();
const CACHE_MAX = 64;

function runCached<T>(key: string, stamp: string, run: () => Promise<T>): Promise<T> {
  const hit = queryCache.get(key);
  if (hit && hit.stamp === stamp) return hit.promise as Promise<T>;
  const t0 = Date.now();
  const promise = run();
  void promise.then(() => perf("query", key, `${Date.now() - t0}ms`)).catch(() => {});
  queryCache.delete(key);
  queryCache.set(key, { stamp, promise });
  // A failed read isn't kept: the next screen tries again.
  promise.catch(() => {
    if (queryCache.get(key)?.promise === promise) queryCache.delete(key);
  });
  while (queryCache.size > CACHE_MAX) queryCache.delete(queryCache.keys().next().value!);
  return promise;
}

/** The current scoring run's stamp, for prefetchQuery; the display units are part of it (a model holds converted numbers). */
export function useQueryStamp(): string {
  const a = useApp();
  const { units } = useUnits();
  return `${a.dataVersion}|${a.today}|${a.timeZone}|${unitsKey(units)}`;
}

/** Works out a keyed view model ahead of time (the cache's), so the screen that needs it opens with it ready. */
export function prefetchQuery<T>(key: string, stamp: string, run: () => Promise<T>): Promise<unknown> {
  return runCached(key, stamp, run).catch(() => undefined);
}

/**
 * Runs `fn(ctx, ...)` and re-runs when the ctx (a new scoring run) or `deps` change. The work starts as the screen
 * mounts; the result reaches the screen once its open transition has landed (useAfterTransition), so the slide runs
 * over the light skeleton and the numbers follow straight away. With a `key` (unique to what `fn` reads, e.g.
 * `sleep:2026-10-08`) the result is shared through the cache for the rest of the scoring run.
 */
export function useQuery<T>(fn: (ctx: QueryCtx) => Promise<T>, deps: React.DependencyList = [], key?: string): QueryResult<T> {
  const ctx = useQueryCtx();
  const opened = useAfterTransition();
  const stamp = useQueryStamp();
  const [r, setR] = React.useState<QueryResult<T>>({ data: undefined, error: null, loading: true });
  // The work starts at once (during the screen's slide, on the JS thread, while the slide runs natively); its result is
  // handed over only once the screen has opened, so the slide never carries a heavy re-render, and the numbers are
  // there the moment it lands.
  const openedRef = React.useRef(opened);
  const waiting = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    openedRef.current = opened;
    if (opened && waiting.current) {
      const deliver = waiting.current;
      waiting.current = null;
      deliver();
    }
  }, [opened]);
  React.useEffect(() => {
    if (!ctx) return;
    let live = true;
    // The same object when already loading (a mount), so no render is spent on it.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a no-op on mount; marks a refetch as loading
    setR((s) => (s.loading ? s : { ...s, loading: true }));
    const job = key ? runCached(key, stamp, () => fn(ctx)) : fn(ctx);
    // Results land as a transition: a screen's numbers are a big render (charts, lists, text to measure), and React
    // slices it so a tap that comes in meanwhile is answered first.
    const deliver = () => {
      job.then(
        (data) => live && React.startTransition(() => setR({ data, error: null, loading: false })),
        // Keep the last good data: a failed background refresh shouldn't blank a screen that was already showing.
        (e) => live && React.startTransition(() => setR((s) => ({ data: s.data, error: e instanceof Error ? e : new Error(String(e)), loading: false }))),
      );
    };
    if (openedRef.current) deliver();
    else waiting.current = deliver;
    return () => {
      live = false;
      if (waiting.current === deliver) waiting.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, key, stamp, ...deps]);
  return r;
}
