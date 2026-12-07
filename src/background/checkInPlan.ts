// The daily check-in reminder, planned day by day (pure: no expo module, so tests and the background can import it).
// Before noon it asks about yesterday; from noon on, about today. A day whose check-in is already done gets none.
import { isMedicineTag } from "@/lib/medicine";
import { DEEP_LINK } from "./decide";

/** Each reminder is set on its own this many days ahead, so a done day can be skipped; topped up as the days pass. */
export const CHECK_IN_DAYS = 14;
/** Fewer days than this left on the schedule: set the next ones. */
export const CHECK_IN_TOP_UP_DAYS = 7;

/** Whether a reminder at `hour` asks about yesterday. */
export const asksYesterday = (hour: number) => hour < 12;

/** Settings' caption for the reminder row. */
export const checkInCaption = (hour: number | null) =>
  hour == null ? "Every day; opens the Journal" : asksYesterday(hour) ? "Every day; asks about yesterday" : "Every day; asks about today";

export const checkInCopy = (yesterday: boolean) =>
  yesterday
    ? { title: "Check in", body: "How was yesterday? Log it before today’s Recovery." }
    : { title: "Check in", body: "How was today? Take a minute for your check-in." };

/** The device's calendar day of `d`, YYYY-MM-DD. */
export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Days from `from` on with a check-in answer. A medicine's row (a dose logged, or the reminder's Taken) is no check-in.
 */
export function checkedInDays(entries: readonly { day: string; tag: string }[], from: string): Set<string> {
  return new Set(entries.filter((e) => e.day >= from && !isMedicineTag(e.tag)).map((e) => e.day));
}

export type CheckInSlot = { id: string; at: Date; day: string; title: string; body: string; url: string };

/**
 * The reminders for the next `days` days after `now`, at hour:minute on the device's clock. Each asks about one day
 * (yesterday for a morning time, else today); a day in `done` is skipped.
 */
export function planCheckIns(hour: number, minute: number, now: Date, done: ReadonlySet<string>, days = CHECK_IN_DAYS): CheckInSlot[] {
  const yesterday = asksYesterday(hour);
  const copy = checkInCopy(yesterday);
  const out: CheckInSlot[] = [];
  for (let k = 0; k <= days; k++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, hour, minute);
    if (at.getTime() <= now.getTime() || out.length >= days) continue;
    const day = dayOf(new Date(at.getFullYear(), at.getMonth(), at.getDate() - (yesterday ? 1 : 0)));
    if (done.has(day)) continue;
    out.push({ id: `${CHECK_IN_PREFIX}${day}`, at, day, ...copy, url: `${DEEP_LINK.journal}?d=${day}` });
  }
  return out;
}

/** Every planned reminder's identifier starts with this; the old fixed daily one was "pulse.checkin". */
export const CHECK_IN_PREFIX = "pulse.checkin.";
