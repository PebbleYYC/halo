import type { HomeVM } from "@/queries";

type Alert = NonNullable<HomeVM["monitorAlert"]>;

// The vitals alert's words. A past day speaks in the past and gives no advice: that day is over.
export function monitorAlertCopy(alert: Alert, today: boolean): { title: string; subtitle: string } {
  if (alert.kind === "illness") {
    return today
      ? {
          title: "Your body may be fighting something",
          subtitle: "Several vitals moved away from your normal range together, a pattern that often comes before feeling unwell. Consider an easier day.",
        }
      : {
          title: "Your body may have been fighting something",
          subtitle: "Several vitals moved away from your normal range together, a pattern that often comes before feeling unwell.",
        };
  }
  const one = alert.count === 1;
  const names = alert.names.length > 1 ? `${alert.names.slice(0, -1).join(", ")} and ${alert.names.at(-1)}` : (alert.names[0] ?? "Some vitals");
  const verb = today ? (one ? "is" : "are") : one ? "was" : "were";
  return {
    title: `${alert.count} ${one ? "vital" : "vitals"} ${today ? "" : `${one ? "was" : "were"} `}outside your normal range`,
    subtitle: `${names} ${verb} outside your usual range. This can be an early sign of illness or heavy strain.`,
  };
}
