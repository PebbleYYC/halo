// The day Halo calls today follows waking, not midnight: until the night's main sleep is in (or 05:00 passes), the day
// you're still up in stays "Today", as WHOOP and Bevel do. The clock's day still drives imports and scoring.
import { addDays, localDay, localMinutes } from "@/lib/time";

/**
 * From 05:00 the clock's day is today even before the night's sleep is in: Fitbit often takes hours to write a night,
 * and holding the day before until then kept the morning's own data (steps, workouts, logs) off Today.
 */
export const WAKE_FALLBACK_MIN = 5 * 60;

/**
 * Today, for the screens: the clock's day once a main sleep ends on it (`lastMainDay`, the newest main sleep's wake day)
 * or 05:00 has passed; before that, the day before. Someone with no sleep recorded at all just gets the clock's day.
 */
export function wakeDay(nowS: number, tz: string, lastMainDay: string | null): string {
  const civil = localDay(nowS, tz);
  if (lastMainDay === null || lastMainDay >= civil) return civil;
  if (localMinutes(nowS, tz) >= WAKE_FALLBACK_MIN) return civil;
  return addDays(civil, -1);
}
