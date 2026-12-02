// Heart rate from the Google Health API for a Health Connect source, when a Google account is connected (the same
// grant as SpO2: heart rate is a health metric). The Fitbit app's feed into Health Connect can miss a workout's heart
// rate entirely (a basketball game read 72 bpm on average there, 153 in the Fitbit app), while Google keeps the band's
// 1-second samples. So wherever Google has samples, they replace Health Connect's for that span; where it has none yet
// (the band hasn't synced to the cloud), Health Connect's stay. Runs after the Health Connect import on every sync.
import { isSignInError } from "../../modules/pulse-google/errors";
import type { Store } from "@/data/store";
import { localDay, localMidnight, addDays } from "@/lib/time";
import { createGoogleClient, GoogleError, localWindows, type TokenProvider } from "./client";
import { readSyncDoc, writeSyncDoc } from "./state";
import { heartRate } from "./sync";

const JOB_KEY = "hr-supplement";
/** The first run and every run look back this far: Health Connect's re-import covers these days each sync. */
const LOOKBACK_DAYS = 3;

export type HrSupplementOptions = {
  timeZone: string;
  token: TokenProvider;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: Pick<Console, "warn">;
};

/** Never throws: a Google failure leaves Health Connect's heart rate in place and returns a warning. */
export async function syncGoogleHeartRate(store: Store, opts: HrSupplementOptions): Promise<{ written: number; warnings: string[] }> {
  const tz = opts.timeZone;
  const nowMs = opts.now ?? Date.now;
  const log = opts.log ?? console;
  const t = Math.floor(nowMs() / 1000);
  try {
    await opts.token(false);
    const client = createGoogleClient({ token: opts.token, timeZone: tz, fetch: opts.fetch, sleep: opts.sleep, now: nowMs });
    const from = localMidnight(addDays(localDay(t, tz), 1 - LOOKBACK_DAYS), tz);
    let written = 0;
    const dirty: string[] = [];
    for (const win of localWindows(from, t, 1, tz)) {
      const hr = await heartRate(client, win);
      if (!hr.size) continue;
      const samples = [...hr].map(([ts, bpm]) => ({ ts, bpm })).sort((a, b) => a.ts - b.ts);
      // Up to Google's newest sample only: after it, Health Connect may already hold what Google hasn't got yet.
      await store.replaceHr(win.start, Math.min(win.end, samples[samples.length - 1].ts + 1), samples);
      written += samples.length;
      dirty.push(localDay(win.start, tz));
    }
    if (dirty.length) await store.markIntradayDirty(dirty);
    const doc = await readSyncDoc();
    doc.jobs[JOB_KEY] = { syncedThrough: t, backfillDone: LOOKBACK_DAYS, backfillTotal: LOOKBACK_DAYS, lastAttemptAt: t, lastSuccessAt: t, lastError: null };
    await writeSyncDoc(doc);
    return { written, warnings: [] };
  } catch (e) {
    if (isSignInError(e)) return { written: 0, warnings: ["hr_sign_in"] };
    log.warn(e instanceof GoogleError ? e.message : "[google] heart rate: internal error");
    return { written: 0, warnings: ["hr_failed"] };
  }
}
