// A background run's note (src/background/task.ts) in words for Settings › Notifications & background. The sync's
// warnings arrive as codes joined by "; " (src/health/sync.ts, src/google/sync.ts, spo2.ts, hrSupplement.ts); each
// known code becomes a short line, anything else shows as is.

const CODE_WORDS: Record<string, string> = {
  history_permission_missing: "Past history not allowed",
  no_fitbit_records: "No Fitbit records found",
  no_paired_device: "No paired device",
  rate_limited: "Google is busy: the rest waits for the next sync",
  hr_sign_in: "Heart rate: sign in to Google again",
  hr_failed: "Couldn't read heart rate",
  spo2_sign_in: "Blood oxygen: sign in to Google again",
  spo2_failed: "Couldn't read blood oxygen",
};

/** "HeartRate" or "heart-rate" → "heart rate". */
function typeWords(t: string): string {
  return t
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .toLowerCase()
    .trim();
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One code in words; unknown text comes back unchanged. */
export function runCodeWords(code: string): string {
  const c = code.trim();
  if (CODE_WORDS[c]) return CODE_WORDS[c];
  const [kind, type] = [
    c.slice(0, c.indexOf(":")),
    c.slice(c.indexOf(":") + 1),
  ];
  if (c.includes(":") && type) {
    if (kind === "permission_missing")
      return `${cap(typeWords(type))} not allowed`;
    if (kind === "type_failed") return `Couldn't read ${typeWords(type)}`;
  }
  return c;
}

/** A run's whole note in words, one per code, joined by " · ". */
export function runNoteWords(note: string): string {
  return note
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map(runCodeWords)
    .join(" · ");
}
