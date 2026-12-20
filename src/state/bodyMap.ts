// The Body map's own marks, kept on this phone only (AsyncStorage), never synced, exported or sent to an AI provider:
// the places you tapped to say it hurts, the Journal symptoms you hid from the figure, where on the head a
// Journal headache sat, and the likeness the figure took from your photo (the photo itself, cut to the body, stays here
// on the phone with it). The page owns their shape (assets/bodymap/body.html); this only keeps what it sends.
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BODY_MAP_KEY = "halo.bodymap";

export type BodyMapMark = { id: string; region: string; p: [number, number, number]; sev: 1 | 2 | 3; from: string; layer?: string; head?: boolean; where?: string | null };
/** The figure's likeness from a photo: the photo itself (JPEG) and its mask (PNG), cut to the body; the points paired
 * between the figure and the photo; how photo pixels map to the figure; and where the face is. */
export type BodyMapLook = { sx: "male" | "female"; photo: string; mask: string; pairs: number[][]; map: { k: number; pa: [number, number]; fa: [number, number]; ps?: [number, number] }; face?: [number, number, number]; iris?: [number, number, number]; back?: { photo: string; mask: string; pairs: number[][]; sh: [number, number]; ank: [number, number] } };
export type BodyMapState = { mine: BodyMapMark[]; hidden: string[]; where: Record<string, string>; look?: BodyMapLook };
export const EMPTY_BODY_MAP: BodyMapState = { mine: [], hidden: [], where: {} };

const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x));
/** A back photo for the likeness: its picture and mask, the paired points, and where its shoulders and ankles are. */
function parseBack(b: unknown): BodyMapLook["back"] | undefined {
  if (!b || typeof b !== "object") return undefined;
  const o = b as NonNullable<BodyMapLook["back"]>;
  if (typeof o.photo !== "string" || !o.photo.startsWith("data:image/jpeg") || o.photo.length > 2_000_000) return undefined;
  if (typeof o.mask !== "string" || !o.mask.startsWith("data:image/png") || o.mask.length > 1_000_000) return undefined;
  if (!Array.isArray(o.pairs) || o.pairs.length < 10 || o.pairs.length > 400 || !o.pairs.every((p) => nums(p, 4))) return undefined;
  if (!nums(o.sh, 2) || !nums(o.ank, 2)) return undefined;
  return { photo: o.photo, mask: o.mask, pairs: o.pairs, sh: o.sh, ank: o.ank };
}
/** A likeness, kept only when every part is there and the right shape (and the pictures are image data, under 2 MB). */
function parseLook(l: unknown): BodyMapLook | undefined {
  if (!l || typeof l !== "object") return undefined;
  const o = l as Partial<BodyMapLook>;
  if (o.sx !== "male" && o.sx !== "female") return undefined;
  if (typeof o.photo !== "string" || !o.photo.startsWith("data:image/jpeg") || o.photo.length > 2_000_000) return undefined;
  if (typeof o.mask !== "string" || !o.mask.startsWith("data:image/png") || o.mask.length > 1_000_000) return undefined;
  if (!Array.isArray(o.pairs) || o.pairs.length < 10 || o.pairs.length > 400 || !o.pairs.every((p) => nums(p, 4))) return undefined;
  const m = o.map;
  if (!m || typeof m.k !== "number" || !Number.isFinite(m.k) || !nums(m.pa, 2) || !nums(m.fa, 2)) return undefined;
  return { sx: o.sx, photo: o.photo, mask: o.mask, pairs: o.pairs, map: { k: m.k, pa: m.pa, fa: m.fa, ...(nums(m.ps, 2) ? { ps: m.ps } : {}) }, ...(nums(o.face, 3) ? { face: o.face } : {}), ...(nums(o.iris, 3) && o.iris.every((v) => v >= 0 && v <= 255) ? { iris: o.iris } : {}), ...(parseBack(o.back) ? { back: parseBack(o.back) } : {}) };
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
