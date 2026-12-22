// The Body map's own choices, kept on this phone only (AsyncStorage): the Journal symptoms you hid from the figure, and
// where on the head a Journal headache sat. The places you tap are Journal entries (screens/health/BodyMap); `mine`
// here only holds marks from before that, which the screen logs in the Journal once and then clears. The page owns their shape (assets/bodymap/body.html); this only keeps what it sends.
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BODY_MAP_KEY = "halo.bodymap";

export type BodyMapMark = { id: string; region: string; p: [number, number, number]; sev: 1 | 2 | 3; from: string; layer?: string; head?: boolean; where?: string | null; note?: string };
/** `base`: with a whole body of your own chosen, the build (BMI, body fat) you had then; the figure changes from there. */
export type BodyMapState = { mine: BodyMapMark[]; hidden: string[]; where: Record<string, string>; base?: { bmi: number; fat: number } };
export const EMPTY_BODY_MAP: BodyMapState = { mine: [], hidden: [], where: {} };

const spot = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === "number" && Number.isFinite(v));

/** The saved state, or the empty one when there is none or it doesn't parse; marks without a spot are dropped. */
export function parseBodyMap(raw: string | null): BodyMapState {
  try {
    const o = raw ? (JSON.parse(raw) as Partial<BodyMapState>) : {};
    const mine = Array.isArray(o.mine) ? o.mine.filter((m) => m && typeof m.id === "string" && typeof m.region === "string" && spot(m.p) && [1, 2, 3].includes(m.sev)) : [];
    const hidden = Array.isArray(o.hidden) ? o.hidden.filter((h): h is string => typeof h === "string") : [];
    const where = o.where && typeof o.where === "object" ? Object.fromEntries(Object.entries(o.where).filter(([, v]) => typeof v === "string")) : {};
    const b = o.base;
    const base = b && typeof b === "object" && Number.isFinite(b.bmi) && Number.isFinite(b.fat) ? { bmi: b.bmi, fat: b.fat } : undefined;
    return { mine, hidden, where, ...(base && { base }) };
  } catch {
    return EMPTY_BODY_MAP;
  }
}

export async function loadBodyMap(): Promise<BodyMapState> {
  return parseBodyMap(await AsyncStorage.getItem(BODY_MAP_KEY).catch(() => null));
}

export async function saveBodyMap(state: BodyMapState): Promise<void> {
  await AsyncStorage.setItem(BODY_MAP_KEY, JSON.stringify(parseBodyMap(JSON.stringify(state)))).catch(() => {});
}
