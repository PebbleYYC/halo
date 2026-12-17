// A sync that brings nothing new: the import wrote the same rows as the one the scores on disk came from, nobody
// edited anything since, and it is the same day and the same app. The rescore (every day replayed) and the screens'
// redraw are then skipped. Only the app's own automatic syncs ask for this (the 5-minute timer, a return, a launch);
// a tap on Sync now, pull to refresh and every edit still rescore.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import type { Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { IMPORT_VERSION } from "@/health/sync";
import { sha } from "@/pipeline/hash";
import { SCORING_VERSION } from "@/pipeline/types";

/** What the scores on disk were made from, and the days a skipped run left marked for stage 1. */
export type ScoredStamp = { key: string; leftDirty: string[] };

const STAMP_KEY = "pulse.sync.scoredStamp";

export async function readStamp(): Promise<ScoredStamp | null> {
  const raw = await AsyncStorage.getItem(STAMP_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as ScoredStamp;
    return typeof s?.key === "string" && Array.isArray(s.leftDirty) ? s : null;
  } catch {
    return null;
  }
}

export const writeStamp = (s: ScoredStamp) => AsyncStorage.setItem(STAMP_KEY, JSON.stringify(s)).catch(() => {});

/** Forgets the stamp: the next sync rescores. */
export const clearStamp = () => AsyncStorage.multiRemove([STAMP_KEY]).catch(() => {});

/**
 * What Halo itself holds that the scoring reads and no import writes: the profile, the journal, logged entries and
 * workout edits. Hashed whole, so an edit from any screen or the Coach changes it, whoever forgot to ask for a rescore.
 */
export async function userDataSignature(store: Store, profile: Profile): Promise<string> {
  const [journal, edits, logged] = await Promise.all([store.allJournal(), store.exerciseEdits(), store.loggedEntries(0, Number.MAX_SAFE_INTEGER)]);
  return sha(JSON.stringify([profile, journal, edits, logged]));
}

/** The stamp's key: the import's fingerprint, the user's data, the day, and the versions that change scoring. */
export const stampKey = (p: { fingerprint: string; userData: string; today: string; appVersion?: string | null }) =>
  [p.fingerprint, p.userData, p.today, SCORING_VERSION, IMPORT_VERSION, p.appVersion ?? Constants.expoConfig?.version ?? "?"].join("|");

/**
 * Nothing new: the same key as the last scoring run's, and no day marked for stage 1 since, other than those a
 * skipped run already left (they hold the same data, and the next real rescore redoes them).
 */
export function unchanged(prev: ScoredStamp | null, key: string, dirtyBefore: string[]): boolean {
  if (!prev || prev.key !== key) return false;
  const left = new Set(prev.leftDirty);
  return dirtyBefore.every((d) => left.has(d));
}
