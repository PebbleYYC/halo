// Home's header state that the web reads from its ShellStatus (src/server/queries/settings.ts): the sync status for
// the battery slot and the wear streak, rebuilt from the app state and the Store.
import * as React from "react";
import { useApp } from "@/state/app";
import type { SyncShellStatus } from "@/ui";
import { syncShellStatus } from "./syncShell";

/** The current time, ticking every `everyMs` so relative labels ("12m") stay fresh. */
export function useNow(everyMs = 60_000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/** The header's sync status: demo data never goes stale; a failed run reads as "Sync failed" until the next one. */
export function useSyncShell(): { status: SyncShellStatus; now: number } {
  const app = useApp();
  const now = useNow();
  return syncShellStatus(app, now);
}

/** The capsule's count: the same rules as the streak page (src/queries/streak.ts). */
export { wearStreak } from "@/queries/streak";

/** A sync or scoring step as a short progress line (src/screens/home/progressLabel.ts). */
export { progressLabel } from "./progressLabel";
