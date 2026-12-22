// Your own 3D model for the Body map (your head, or your whole body): a .glb you pick, copied into the app's own
// files on this phone. Android's Auto Backup leaves it out: the app's backup rules (expo-secure-store's, which
// name only shared preferences) back up nothing from its files. It's never uploaded or synced.
//
// A pick is checked before anything is replaced: the copy must be a glTF binary of a sane size, and it stays a trial
// until the Body map has opened it; only then is the one before it deleted. So a wrong file never loses the one
// that worked.
import { File, Paths } from "expo-file-system";
import { getInfoAsync, readAsStringAsync } from "expo-file-system/legacy";

const PREFIX = "bodymap-model-";
/** The largest model kept: a head with every hair as a strand is about 40 MB. */
export const MODEL_MAX = 96 * 1024 * 1024;

export type GlbCheck = "ok" | "not-glb" | "too-big" | "cut-short";

/** Whether a file is a glTF binary (.glb) to try: its first 12 bytes ("glTF", version 2, its length) and its size. */
export function checkGlb(head: Uint8Array, size: number): GlbCheck {
  if (head.length < 12) return "not-glb";
  const v = new DataView(head.buffer, head.byteOffset, 12);
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2) return "not-glb";
  if (size > MODEL_MAX) return "too-big";
  if (v.getUint32(8, true) > size) return "cut-short";
  return "ok";
}

const models = (): File[] => {
  try {
    return Paths.document.list().filter((f): f is File => f instanceof File && f.name.startsWith(PREFIX) && f.name.endsWith(".glb"));
  } catch {
    return [];
  }
};
const stamp = (f: File) => Number(f.name.slice(PREFIX.length, -4)) || 0;

/** The model in use: the newest one kept. */
export function currentModel(): File | null {
  return models().sort((a, b) => stamp(b) - stamp(a))[0] ?? null;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Bytes from base64 (a few, so no library). */
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, ""), out: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]) : 0));
    out.push((n[0] << 2) | (n[1] >> 4));
    if (i + 2 < clean.length) out.push(((n[1] & 15) << 4) | (n[2] >> 2));
    if (i + 3 < clean.length) out.push(((n[2] & 3) << 6) | n[3]);
  }
  return Uint8Array.from(out);
}

/** A picked file copied in as a trial, when it passes the check; otherwise why not (and nothing is left behind). */
export async function trialModel(picked: File): Promise<File | Exclude<GlbCheck, "ok">> {
  const trial = new File(Paths.document, `${PREFIX}${Date.now()}.glb`);
  picked.copy(trial);
  let head: Uint8Array = new Uint8Array(0), size = 0;
  try {
    // (its first 12 bytes, read the old way: a file handle on the copy doesn't open on every phone)
    head = fromBase64(await readAsStringAsync(trial.uri, { encoding: "base64", position: 0, length: 12 }));
    const info = await getInfoAsync(trial.uri);
    size = info.exists ? info.size : 0;
  } catch {
    // (read as too short)
  }
  const ok = checkGlb(head, size);
  if (ok === "ok") return trial;
  dropModel(trial);
  return ok;
}

/** Keeps this one and deletes every other. */
export function keepModel(keep: File): void {
  for (const f of models()) if (f.uri !== keep.uri) dropModel(f);
}

export function dropModel(f: File): void {
  try {
    if (f.exists) f.delete();
  } catch {
    // (gone already)
  }
}

/** Deletes them all. */
export function dropAllModels(): void {
  for (const f of models()) dropModel(f);
}

/** What the Body map says when a pick doesn't pass. */
export const MODEL_PROBLEM: Record<Exclude<GlbCheck, "ok">, string> = {
  "not-glb": "That isn't a .glb 3D model. Your current one is unchanged.",
  "too-big": "That model is too large (over 96 MB). Your current one is unchanged.",
  "cut-short": "That file looks cut short. Your current one is unchanged.",
};
