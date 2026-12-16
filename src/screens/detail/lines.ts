// The detail screens' small pure helpers, kept apart from their views so vitest runs them: the words a Strain band
// goes by, the day against its Strain Target in a line, a night's dates as Apple Health writes them, and a daily series
// from the chart explorer's query cut to end on the day a screen shows.
import { DAY, clock, formatDay, formatValue } from "@/lib/format";
import { addDays, localDay } from "@/lib/time";
import type { ChartSeriesVM } from "@/queries/chart";
import type { TrendPoint } from "@/ui/components/TrendChart";

/** The Strain bands as "How Strain works" names them: 0-9.9 light, 10-13.9 moderate, 14-17.9 strenuous, 18-21 all out. */
export function strainWord(v: number): string {
  const s = Math.round(v * 10) / 10;
  return s >= 18 ? "All out" : s >= 14 ? "Strenuous" : s >= 10 ? "Moderate" : "Light";
}

/**
 * The day against its Strain Target, in a line: below it (by how much), inside it, or past it; nothing without both.
 * A past day speaks of "that day" and gives no advice for tonight.
 */
export function targetLine(strain: number | null, t: { low: number; high: number } | null, isToday = true): string | null {
  if (strain === null || !t) return null;
  // Compared as shown, to one decimal (10.34 against up to 10.26 is "10.3 of 8.2 to 10.3": inside).
  const r1 = (x: number) => Math.round(x * 10) / 10;
  [strain, t] = [r1(strain), { low: r1(t.low), high: r1(t.high) }];
  const whose = isToday ? "today’s" : "that day’s";
  if (strain < t.low) return `${formatValue("decimal1", t.low - strain)} below ${whose} Strain Target of ${formatValue("decimal1", t.low)} to ${formatValue("decimal1", t.high)}.`;
  if (strain > t.high) return isToday ? "Past today’s Strain Target: prioritise sleep tonight." : "Past that day’s Strain Target.";
  return `Inside ${whose} Strain Target.`;
}

/** A night's dates as Apple Health writes them: "Oct 16–17" across midnight, "Oct 17" within a day, "Sep 30 – Oct 1". */
export function nightDates(bed: number, wake: number, timeZone: string): string {
  const from = localDay(Math.floor(bed / 1000), timeZone);
  const to = localDay(Math.floor(wake / 1000), timeZone);
  if (from === to) return formatDay(to, DAY.monthDay);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${formatDay(from, DAY.monthDay)}–${Number(to.slice(8))}`;
  return `${formatDay(from, DAY.monthDay)} – ${formatDay(to, DAY.monthDay)}`;
}

/** The night from `day` into the next, as nightDates writes it: "Nov 27–28", "Sep 30 – Oct 1". */
export function nightFrom(day: string): string {
  const to = addDays(day, 1);
  if (day.slice(0, 7) === to.slice(0, 7)) return `${formatDay(day, DAY.monthDay)}–${Number(to.slice(8))}`;
  return `${formatDay(day, DAY.monthDay)} – ${formatDay(to, DAY.monthDay)}`;
}

/**
 * Sleep's two titles that name a night: the insight on the night that ended on `day`, the planner on the night after it.
 * Today keeps "last night" and "tonight"; a past day names its nights by date, so they don't speak of tonight.
 */
export function sleepTitles(day: string, isToday: boolean): { insight: string; planner: string } {
  if (isToday) return { insight: "Last night’s sleep", planner: "Tonight’s sleep" };
  return { insight: `Sleep, ${nightFrom(addDays(day, -1))}`, planner: `Sleep, ${nightFrom(day)}` };
}

/** The planner's footer: the night's need and the minutes each bedtime leaves to fall asleep, in the past on a past day. */
export function plannerFooter(need: string, latencyMin: number, isToday: boolean): string {
  const lead = isToday ? `You need ${need} tonight.` : `You needed ${need} that night.`;
  if (latencyMin < 1) return lead;
  return `${lead} Each bedtime ${isToday ? "allows" : "allowed"} ${Math.round(latencyMin)} min to fall asleep.`;
}

/** A daily series from the chart explorer's query as a trend's points, ending on `day` (a year at most). */
export function seriesPoints(s: Pick<ChartSeriesVM, "days" | "values" | "provisional">, day: string): TrendPoint[] {
  const end = s.days.findIndex((x) => x > day);
  const upto = end === -1 ? s.days.length : end;
  const from = Math.max(0, upto - 365);
  return s.days.slice(from, upto).map((date, i) => ({ date, value: s.values[from + i], provisional: s.provisional[from + i] }));
}

/**
 * When hard training is ready again, by calendar day in `tz`: "around 06:00" today, "tomorrow around 06:00", within the week
 * "Wednesday around 01:00", later "Wed, Dec 9 around 01:00". `now` and `readyAt` are epoch ms.
 */
export function readyLine(readyAt: number, now: number, tz: string): string {
  const time = clock(readyAt, tz);
  const today = localDay(now / 1000, tz);
  const day = localDay(readyAt / 1000, tz);
  const when =
    day <= today ? "" : day === addDays(today, 1) ? "tomorrow " : day < addDays(today, 7) ? `${formatDay(day, { weekday: "long" })} ` : `${formatDay(day, DAY.short)} `;
  return `Ready for hard training ${when}around ${time}`;
}
