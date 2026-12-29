// What the Edit activity sheet would save, and whether it differs from the workout as it stands (#323).
import type { ActivityVM } from "@/queries";

export type ActivityDraft = { type: string; name: string; startTs: number; lengthS: number };

/** True when saving the draft would store nothing new: same type, name (trimmed), start and length. */
export function draftUnchanged(edit: ActivityVM["edit"], draft: ActivityDraft): boolean {
  return draft.type === edit.type && draft.name.trim() === (edit.name ?? "").trim() && draft.startTs === edit.startTs && draft.lengthS === edit.endTs - edit.startTs;
}
