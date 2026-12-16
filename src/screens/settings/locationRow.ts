import type { LocationAccess } from "@/weather/place";

/**
 * What the Headache risk location row does. Once Android stops asking ("denied"), only Android settings can turn
 * location back on, so the row opens them instead of asking again.
 */
export function locationRowAction(access: LocationAccess | null): "open-settings" | "ask" {
  return access === "denied" ? "open-settings" : "ask";
}

/** True when location just became allowed, e.g. on coming back from Android settings: the weather should refetch. */
export function locationRegained(before: LocationAccess | null, now: LocationAccess): boolean {
  return before !== null && before !== "granted" && now === "granted";
}
