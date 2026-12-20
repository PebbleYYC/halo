// The Body map's own marks, kept on this phone only (AsyncStorage), never synced, exported or sent to an AI provider:
// the places you tapped to say it hurts, the Journal symptoms you hid from the figure, where on the head a
// Journal headache sat, and the look the figure took from your photo (only a mix of body shapes and two colours, never
// the photo). The page owns their shape (assets/bodymap/body.html); this only keeps what it sends.
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BODY_MAP_KEY = "halo.bodymap";

export type BodyMapMark = { id: string; region: string; p: [number, number, number]; sev: 1 | 2 | 3; from: string; layer?: string; head?: boolean; where?: string | null };
/** The figure's look, read from a photo: how much of each body shape (-1 to 1) is mixed in, and skin and hair colour. */
export type BodyMapLook = { w: Record<string, number>; skin?: [number, number, number]; hair?: [number, number, number] };
export type BodyMapState = { mine: BodyMapMark[]; hidden: string[]; where: Record<string, string>; look?: BodyMapLook };
export const EMPTY_BODY_MAP: BodyMapState = { mine: [], hidden: [], where: {} };

const colour = (c: unknown): c is [number, number, number] => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === "number" && v >= 0 && v <= 4);
/** A look, keeping only shape amounts that are numbers from -1 to 1. */
function parseLook(l: unknown): BodyMapLook | undefined {
  if (!l || typeof l !== "object") return undefined;
  const o = l as Partial<BodyMapLook>;
  if (!o.w || typeof o.w !== "object") return undefined;
  const w = Object.fromEntries(Object.entries(o.w).filter(([, v]) => typeof v === "number" && v >= -1 && v <= 1));
  return { w, ...(colour(o.skin) ? { skin: o.skin } : {}), ...(colour(o.hair) ? { hair: o.hair } : {}) };
}
const spot = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === "number" && Number.isFinite(v));

/** The saved state, or the empty one when there is none or it doesn't parse; marks without a spot are dropped. */
export function parseBodyMap(raw: string | null): BodyMapState {
  try {
    const o = raw ? (JSON.parse(raw) as Partial<BodyMapState>) : {};
    const mine = Array.isArray(o.mine) ? o.mine.filter((m) => m && typeof m.id === "string" && typeof m.region === "string" && spot(m.p) && [1, 2, 3].includes(m.sev)) : [];
    const hidden = Array.isArray(o.hidden) ? o.hidden.filter((h): h is string => typeof h === "string") : [];
    const where = o.where && typeof o.where === "object" ? Object.fromEntries(Object.entries(o.where).filter(([, v]) => typeof v === "string")) : {};
    const look = parseLook(o.look);
    return look ? { mine, hidden, where, look } : { mine, hidden, where };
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
