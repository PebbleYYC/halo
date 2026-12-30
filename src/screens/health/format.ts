// Health formatting helpers, ported from Halo's src/app/(app)/health/format.ts (tones are theme token names), and the
// Halo Age screen's small pure sums: the age scale's span and the week-on-week change.
import { durationWords, formatValue } from "@/lib/format";
import { addDays } from "@/lib/time";
import { minutesText } from "@/queries/outlook";
import { nightFrom } from "@/screens/detail/lines";
import type { CalmPalette } from "@/ui/calm";
import type { ColorToken } from "@/ui/theme";

/**
 * 78 → "78th", 22 → "22nd", 11 → "11th". English rules by hand: Hermes has no Intl.PluralRules (the web uses it),
 * so constructing one at module load crashes the app on Android.
 */
export const ordinal = (n: number) => {
  const r = Math.round(n);
  const tens = Math.abs(r) % 100;
  const ones = Math.abs(r) % 10;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th";
  return `${r}${suffix}`;
};

/** "2.3 years younger" / "1.0 years older" / "Same as your age" (spec §6), with its tone token. */
export function ageDelta(delta: number): { text: string; short: string; tone: ColorToken } {
  const v = formatValue("decimal1", Math.abs(delta));
  // `short` is for inside the orb, where the card's head already says what the number is: "−2.3 years".
  if (v === "0.0") return { text: "Same as your age", short: "Same as your age", tone: "foregroundSecondary" };
  return delta < 0
    ? { text: `${v} years younger`, short: `−${v} years`, tone: "optimal" }
    : { text: `${v} years older`, short: `+${v} years`, tone: "warning" };
}

/** The age scale's span: whole fives around both ages, with a few years of air either side, at least ten years wide. */
export function ageSpan(a: number, b: number): [number, number] {
  const lo = Math.floor((Math.min(a, b) - 4) / 5) * 5;
  const hi = Math.ceil((Math.max(a, b) + 4) / 5) * 5;
  return [lo, Math.max(hi, lo + 10)];
}

export { weekBefore } from "@/queries/health";

/** "excellent" (the core's key) → "Excellent". */
export const categoryWord = (c: string) => c.charAt(0).toUpperCase() + c.slice(1).toLowerCase();

/**
 * The five category words under the 0–100 percentile ruler, each centred over the span it names (Poor 0–40 … Superior
 * 95–100 for floors 40 / 60 / 80 / 95). Neighbours sit on alternate rows, so a narrow span (Superior's 5) never
 * crowds the next word; centres stay 10–90% in so no word runs off either end.
 */
export function categorySpans(floors: { fair: number; good: number; excellent: number; superior: number }) {
  const edges = [0, floors.fair, floors.good, floors.excellent, floors.superior, 100];
  return ["Poor", "Fair", "Good", "Excellent", "Superior"].map((word, i) => ({
    word,
    centre: Math.min(90, Math.max(10, (edges[i] + edges[i + 1]) / 2)),
    row: i % 2,
  }));
}

/** VO2 max category word colour (spec §7.6). */
export function categoryTone(c: string): ColorToken {
  const k = c.toLowerCase();
  return k === "excellent" || k === "superior" ? "optimal" : k === "good" ? "foreground" : "warning";
}

/** The VO2 max category word's Calm ink: excellent and superior in mint, good in ink, the rest in sand. */
export function categoryInk(c: CalmPalette, category: string): string {
  const t = categoryTone(category);
  return t === "optimal" ? c.tintInk.mint : t === "warning" ? c.tintInk.sand : c.ink;
}

/** Stress's line for a day with no still minutes: "yet today" only on today, as a past day is over. */
export const stressEmpty = (isToday: boolean) => (isToday ? "No still minutes to score yet today." : "No still minutes scored on this day.");

/** Stress Monitor's day chart with no still minutes: the same day-aware line, then why. */
export const stressChartEmpty = (isToday: boolean) => `${stressEmpty(isToday)} Stress is measured only while you are not moving.`;

/**
 * The Stress card's line against a typical same weekday. Today is still running: "more" is already true when it shows,
 * "under" only so far, and within a minute either way is about the same.
 */
export function stressVsLine(highMin: number, typicalMin: number | null, weekday: string): { text: string; dir: "up" | "down" | "flat" } | null {
  if (typicalMin === null) return null;
  if (highMin > typicalMin + 1) return { text: `More than a typical ${weekday}`, dir: "up" };
  if (highMin < typicalMin - 1) return { text: `So far, under a typical ${weekday}`, dir: "down" };
  return { text: `About the same as a typical ${weekday} so far`, dir: "flat" };
}

/** The Stress card's spoken label: "Stress: 45 minutes of high stress today", then the line against a typical day. */
export const stressCardLabel = (highMin: number, vsLine: string | null) => `Stress: ${durationWords(highMin)} of high stress today${vsLine ? `. ${vsLine}` : ""}`;

/**
 * Health Monitor's two titles for the night that ended on `day`: "last night" on today, the night's dates on a past
 * day, as Sleep names its nights ("Vitals, Nov 27–28").
 */
export function monitorTitles(day: string, isToday: boolean): { vitals: string; readings: string } {
  if (isToday) return { vitals: "Last night’s vitals", readings: "Last night’s readings" };
  const night = nightFrom(addDays(day, -1));
  return { vitals: `Vitals, ${night}`, readings: `Readings, ${night}` };
}

/** The Body map card's line: today speaks of last night; a past day of that night, which the screen's title names. */
export function bodyMapContext(isToday: boolean): string {
  return `See where it hurts in 3D, with ${isToday ? "last" : "that"} night’s vitals on your heart, lungs and brain`;
}

/** A metric's "This week" card in one duration form: "2 h 15 min" of "2 h 30 min", and the sentence under its bar. */
export function weeklyText(total: number, target: number, from: string, to: string) {
  return {
    value: minutesText(total),
    target: `of ${minutesText(target)}`,
    sentence: `${from} – ${to}, toward the ${minutesText(target)} a week the WHO recommends`,
  };
}
