// At app start (src/state/app.tsx's boot) and after a settings change: the task registration and the check-in
// schedule made to match the settings. Idempotent, never throws.
import { applyCheckIn } from "./checkIn";
import { installNotificationHandler, notificationPermission } from "./notify";
import { readSettings } from "./settings";
import { syncRegistration } from "./task";
import { syncMedReminders } from "./medReminders";

export async function startBackground(): Promise<void> {
  try {
    installNotificationHandler();
    const s = await readSettings();
    // The task also runs the update check, so it stays registered while either is on.
    await syncRegistration(s.backgroundSync || s.updates);
    await applyCheckIn(s);
    // Medicine reminders back on the schedule (a reinstall or a cleared schedule loses them); only once allowed.
    if ((await notificationPermission()) === "granted") await syncMedReminders();
  } catch (e) {
    console.warn("[background] start", e instanceof Error ? e.message : String(e));
  }
}

/** The daily reminder on the system's schedule, or off, as the settings say (checkIn.ts). */
export { applyCheckIn };
