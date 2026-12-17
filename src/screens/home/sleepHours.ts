// The Today hero's night, written and spoken the way Sleep writes it: "7 h", "45 min", "6 h 28 min".
import { durationWords } from "@/lib/format";
import { minutesText } from "@/queries/outlook";

const known = (min: number | null | undefined): min is number => min != null && Number.isFinite(min);

/** "7 h", "45 min", "6 h 28 min", or null with no night. */
export const hoursText = (min: number | null | undefined) => (known(min) ? minutesText(min) : null);

/** "7 hours", "45 minutes", "6 hours 28 minutes", for a screen reader. */
export const hoursSpoken = (min: number | null | undefined) => (known(min) ? durationWords(min) : "no sleep recorded");
