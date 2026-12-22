// Your own 3D model for the Body map (your head, or your whole body): a .glb you pick, copied into the app's own
// files on this phone. Android's Auto Backup leaves it out: the app's backup rules (expo-secure-store's, which
// name only shared preferences) back up nothing from its files. It's never uploaded or synced.
//
// A pick is a trial until the Body map has opened it (the page's own glTF loader is the check); only then is the one
// before it deleted. So a wrong file never loses the one that worked.
import { File, Paths } from "expo-file-system";
import { copyAsync } from "expo-file-system/legacy";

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

/** A picked file copied in as a trial, unless it's too large (then nothing is left behind). */
export async function trialModel(picked: File): Promise<File | "too-big"> {
  const trial = new File(Paths.document, `${PREFIX}${Date.now()}.glb`);
  // (copied the old way: the picker hands over a content:// address, which File.copy leaves empty on some phones)
  await copyAsync({ from: picked.uri, to: trial.uri });
  let size = 0;
  try {
    size = trial.size ?? 0;
  } catch {
    // (unknown: let the page try it)
  }
  if (size <= MODEL_MAX) return trial;
  dropModel(trial);
  return "too-big";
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
