import type { KeyStat } from "@/queries/types";

/** True when at least one shown stat has a value and a 30-day average to set it against (#252). */
export const comparesToAverage = (stats: Pick<KeyStat, "metric" | "average">[]) => stats.some((k) => k.metric.value !== null && k.average !== null);
