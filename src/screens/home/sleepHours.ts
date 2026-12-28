// The Today hero's night, written and spoken the way Sleep writes it: "7 h", "45 min", "6 h 28 min".
import { durationWords } from "@/lib/format";
import { minutesText } from "@/queries/outlook";

const known = (min: number | null | undefined): min is number => min != null && Number.isFinite(min);

/** "7 h", "45 min", "6 h 28 min", or null with no night. */
export const hoursText = (min: number | null | undefined) => (known(min) ? minutesText(min) : null);

/** The night's headline parts, number and unit: [7, "h"], [45, "min"], [6, "h", 28, "min"]; a zero part is dropped. */
export const hoursParts = (min: number | null | undefined): { n: number; unit: "h" | "min" }[] | null => {
  if (!known(min)) return null;
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const parts: { n: number; unit: "h" | "min" }[] = [];
  if (h > 0) parts.push({ n: h, unit: "h" });
  if (m % 60 > 0 || h === 0) parts.push({ n: m % 60, unit: "min" });
  return parts;
};

/** "7 hours", "45 minutes", "6 hours 28 minutes", for a screen reader. */
export const hoursSpoken = (min: number | null | undefined) => (known(min) ? durationWords(min) : "no sleep recorded");

/** How a night sits against the sleep need: met at or above it, close within 30 min of it, else short. */
export type NeedStatus = "none" | "met" | "close" | "short";

export const needStatus = (asleep: number | null | undefined, goalMin: number): NeedStatus =>
  !known(asleep) ? "none" : asleep >= goalMin ? "met" : asleep >= goalMin - 30 ? "close" : "short";

/** The This week card's line under the night's hours. */
export const NEED_LINE: Record<NeedStatus, string> = {
  none: "No sleep recorded for this night",
  met: "You met your sleep need",
  close: "Close to your sleep need",
  short: "Short of your sleep need",
};
