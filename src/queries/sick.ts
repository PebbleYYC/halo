// Being ill, as the owner logs it: symptoms that mean illness (feeling sick, fever, cough, congestion, sore throat) or the
// check-in's Illness answer. While that is recent, Halo knows he is unwell: Today says so instead of warning that his
// body "may be fighting something", the strain advice is rest, and low HRV reads as expected. It ends three days after
// the last such log, or when he says he's better.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { addDays } from "@/lib/time";
import type { LoggedEntryRow } from "@/data/store";
import type { JournalEntry } from "@/data/types";
import { SYMPTOMS } from "./log";
import type { QueryCtx } from "./ctx";

/** Symptoms that mean being ill (not allergies, a headache or a sore back on their own). */
export const ILLNESS_SYMPTOMS = new Set(["SICK", "FEVER", "COUGH", "CONGESTION", "SORE_THROAT"]);
/** A log this many days old still counts: a cold doesn't get logged every day. */
export const SICK_GRACE_DAYS = 2;
const BETTER_KEY = "halo.sick.better";

/** A log behind the illness: when, and what it said (the check-in's Illness answer has no symptoms). */
export type SickLog = { day: string; ts: number | null; symptoms: string[] };
export type SickSpell = { since: string; last: string; symptoms: string[]; logs: SickLog[] };

const LABEL = new Map<string, string>(SYMPTOMS.map(([k, l]) => [k, l]));

/**
 * The illness `day` falls in, from the symptom logs and the journal: the latest illness day at most two days back
 * (and after any "I'm better"), back to where a gap of more than two days begins. Null when well.
 */
export function sickSpellFrom(entries: readonly (Pick<LoggedEntryRow, "type" | "day" | "data"> & { ts?: number })[], journal: readonly JournalEntry[], day: string, betterDay: string | null): SickSpell | null {
  const byDay = new Map<string, string[]>();
  const logs: SickLog[] = [];
  const mark = (d: string, s: string | null) => {
    if (d > day) return;
    const list = byDay.get(d) ?? [];
    if (s) list.push(s);
    byDay.set(d, list);
  };
  for (const e of entries) {
    if (e.type !== "symptoms") continue;
    const list = (e.data as { symptoms?: unknown } | null)?.symptoms;
    if (!Array.isArray(list)) continue;
    const ill = list.filter((s): s is string => typeof s === "string" && ILLNESS_SYMPTOMS.has(s));
    if (ill.length) {
      for (const s of ill) mark(e.day, s);
      if (e.day <= day) logs.push({ day: e.day, ts: e.ts ?? null, symptoms: list.filter((s): s is string => typeof s === "string").map((s) => LABEL.get(s) ?? s) });
    }
  }
  for (const j of journal)
    if (j.tag === "illness" && j.value > 0) {
      mark(j.day, null);
      if (j.day <= day) logs.push({ day: j.day, ts: null, symptoms: [] });
    }
  const days = [...byDay.keys()].sort();
  const last = days.at(-1);
  if (!last || last < addDays(day, -SICK_GRACE_DAYS)) return null;
  if (betterDay && betterDay >= last) return null;
  let since = last;
  for (let i = days.length - 2; i >= 0; i--) {
    if (days.at(i)! < addDays(since, -(SICK_GRACE_DAYS + 1))) break;
    since = days.at(i)!;
  }
  if (betterDay && since <= betterDay) since = days.find((d) => d > betterDay) ?? last;
  // The symptoms named are the recent ones (the last three days of logs), not every one since the start: a fever on
  // day one of a two-week cold isn't what the owner has now.
  const recent = addDays(last, -SICK_GRACE_DAYS);
  const count = new Map<string, number>();
  for (const d of days) if (d >= since && d >= recent) for (const s of byDay.get(d)!) count.set(s, (count.get(s) ?? 0) + 1);
  const symptoms = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => (LABEL.get(s) ?? s).toLowerCase());
  const shown = logs.filter((l) => l.day >= since).sort((a, b) => (b.day === a.day ? (b.ts ?? 0) - (a.ts ?? 0) : b.day < a.day ? -1 : 1));
  return { since, last, symptoms, logs: shown };
}

/** Today's illness, if any. */
export async function sickSpell(ctx: Pick<QueryCtx, "store" | "now">, day: string): Promise<SickSpell | null> {
  const [entries, journal, better] = await Promise.all([
    ctx.store.loggedEntries(ctx.now - 30 * 86_400, 2000),
    ctx.store.allJournal(),
    AsyncStorage.getItem(BETTER_KEY).catch(() => null),
  ]);
  return sickSpellFrom(entries, journal.filter((j) => j.day >= addDays(day, -30)), day, better);
}

/** "I'm better": ends the illness as of `day`; a new illness log starts a new one. */
export const markBetter = (day: string) => AsyncStorage.setItem(BETTER_KEY, day);

/** "cough, congestion and sore throat"; "" when only the check-in said ill. */
export function symptomList(s: SickSpell): string {
  const l = s.symptoms.slice(0, 3);
  return l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : (l[0] ?? "");
}
