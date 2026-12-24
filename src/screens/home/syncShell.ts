// The band's sync status from the app state, as every tab's top bar shows it (useSyncShell in status.ts).
import { syncFailureText } from "@/google/status";
import type { SyncShellStatus } from "@/ui/components/SyncStatus";

/** Sync is "behind" after two hours without a successful import (the web's STALE_MS). */
export const STALE_MS = 2 * 3600_000;

type AppSync = {
  source: string | null;
  status: string;
  error: string | null;
  sync: { lastSyncTs: number | null; lastError: string | null };
  timeZone?: string;
};

/** Why the last run failed: this session's error, else the one a background run stored. */
export function syncFailure(app: Pick<AppSync, "error" | "sync">): string | null {
  return app.error ?? app.sync.lastError;
}

/** The sheet's failure line: hidden while a sync runs; Google's raw codes read in words, as on More. */
export function syncFailureLine(app: Pick<AppSync, "source" | "status" | "error" | "sync">): string | null {
  const failed = syncFailure(app);
  if (!failed || app.status === "syncing") return null;
  return app.source === "google" ? syncFailureText(failed) : failed;
}

/** Demo data never goes stale; a failed run reads as "Sync failed" until the next one. */
export function syncShellStatus(app: AppSync, now: number): { status: SyncShellStatus; now: number } {
  const demo = app.source === "demo";
  const last = app.sync.lastSyncTs !== null ? app.sync.lastSyncTs * 1000 : null;
  const error = !!syncFailure(app);
  const stale = !demo && (last === null || now - last > STALE_MS);
  const state: SyncShellStatus["sync"]["state"] = app.status === "syncing" ? "syncing" : error ? "error" : stale ? "stale" : "ok";
  return {
    status: {
      mode: demo ? "demo" : "google",
      sync: { state, lastSuccessAt: last },
      connection: app.source ? (app.status === "syncing" && last === null ? "importing" : "connected") : "not_connected",
      timeZone: app.timeZone,
    },
    now: Math.max(now, last ?? 0),
  };
}
