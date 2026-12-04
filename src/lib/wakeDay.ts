// The day Halo calls today follows waking, not midnight: until the night's main sleep is in (or noon passes), the day
// you're still up in stays "Today", as WHOOP and Bevel do. The clock's day still drives imports and scoring.
import { addDays, localDay, localMinutes } from "@/lib/time";

/** From noon the clock's day is today even with no sleep recorded: a night without the tracker never stalls the app. */
export const WAKE_FALLBACK_MIN = 12 * 60;

/**
 * Today, for the screens: the clock's day once a main sleep ends on it (`lastMainDay`, the newest main sleep's wake day)
 * or noon has passed; before that, the day before. Someone with no sleep recorded at all just gets the clock's day.
 */
export function wakeDay(nowS: number, tz: string, lastMainDay: string | null): string {
  const civil = localDay(nowS, tz);
  if (lastMainDay === null || lastMainDay >= civil) return civil;
  if (localMinutes(nowS, tz) >= WAKE_FALLBACK_MIN) return civil;
  return addDays(civil, -1);
}
