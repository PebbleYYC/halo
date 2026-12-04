import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import type { Store } from "@/data/store";
import { applyNativeWidgetSnapshot, clearNativeWidgetSnapshot } from "../../modules/pulse-widget";

export const WIDGET_SNAPSHOT_KEY = "halo.widget.snapshot.v1";

export type WidgetSnapshot = {
  hasData: boolean;
  day: string;
  energyPct: number | null;
  recoveryPct: number | null;
  strain: number | null;
  sleepPct: number | null;
  hrvMs: number | null;
  rhrBpm: number | null;
  updatedAt: number;
};

function extractNumber(obj: unknown, keys: string[]): number | null {
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

export async function pushWidgetSnapshot(store: Store, day: string): Promise<WidgetSnapshot> {
  const snap: WidgetSnapshot = {
    hasData: false,
    day,
    energyPct: null,
    recoveryPct: null,
    strain: null,
    sleepPct: null,
    hrvMs: null,
    rhrBpm: null,
    updatedAt: Date.now(),
  };

  if (Platform.OS !== "android") return snap;

  try {
    const [scoreRow, allMetrics] = await Promise.all([
      store.getScores(day).catch(() => null),
      store.allMetrics().catch(() => []),
    ]);

    const sortedMetrics = [...allMetrics].sort((a, b) => String(a.day).localeCompare(String(b.day)));
    const dayMetrics =
      sortedMetrics.find((m) => m.day === day) ??
      sortedMetrics[sortedMetrics.length - 1] ??
      null;

    const effectiveRow = scoreRow ?? (dayMetrics?.day ? await store.getScores(dayMetrics.day).catch(() => null) : null);

    const rawEnergy = extractNumber(effectiveRow?.energy_bank, ["current", "remaining", "end", "balance", "score", "value"]);
    const rawRecovery = extractNumber(effectiveRow?.recovery, ["score", "recovery", "value", "percentage"]);
    const rawStrain = extractNumber(effectiveRow?.strain, ["strain", "score", "dayStrain", "value"]);
    const rawSleep = extractNumber(effectiveRow?.sleep, ["performance", "score", "efficiency", "value"]);

    snap.day = effectiveRow?.day ?? dayMetrics?.day ?? day;
    snap.energyPct = rawEnergy !== null ? Math.max(0, Math.min(100, Math.round(rawEnergy))) : null;
    snap.recoveryPct = rawRecovery !== null ? Math.max(0, Math.min(100, Math.round(rawRecovery))) : null;
    snap.strain = rawStrain !== null ? Math.max(0, Math.min(21, Number(rawStrain.toFixed(1)))) : null;
    snap.sleepPct = rawSleep !== null ? Math.max(0, Math.min(100, Math.round(rawSleep))) : null;
    snap.hrvMs = dayMetrics?.hrvMs != null && Number.isFinite(dayMetrics.hrvMs) ? Math.round(dayMetrics.hrvMs) : null;
    snap.rhrBpm = dayMetrics?.rhrBpm != null && Number.isFinite(dayMetrics.rhrBpm) ? Math.round(dayMetrics.rhrBpm) : null;
    snap.hasData =
      snap.energyPct !== null ||
      snap.recoveryPct !== null ||
      snap.strain !== null ||
      snap.sleepPct !== null ||
      snap.hrvMs !== null ||
      snap.rhrBpm !== null;

    await AsyncStorage.setItem(WIDGET_SNAPSHOT_KEY, JSON.stringify(snap)).catch(() => {});
    applyNativeWidgetSnapshot({
      hasData: snap.hasData,
      day: snap.day,
      energyPct: snap.energyPct,
      recoveryPct: snap.recoveryPct,
      strain: snap.strain,
      sleepPct: snap.sleepPct,
      hrvMs: snap.hrvMs,
      rhrBpm: snap.rhrBpm,
    });
  } catch {
    // Keep sync and app resilient
  }

  return snap;
}

export async function clearWidgetSnapshot(day = "--"): Promise<void> {
  const empty: WidgetSnapshot = {
    hasData: false,
    day,
    energyPct: null,
    recoveryPct: null,
    strain: null,
    sleepPct: null,
    hrvMs: null,
    rhrBpm: null,
    updatedAt: Date.now(),
  };
  await AsyncStorage.setItem(WIDGET_SNAPSHOT_KEY, JSON.stringify(empty)).catch(() => {});
  if (Platform.OS === "android") {
    clearNativeWidgetSnapshot();
  }
}
