import { requireOptionalNativeModule } from "expo-modules-core";

export type NativeWidgetPayload = {
  hasData: boolean;
  day: string;
  energyPct: number | null;
  recoveryPct: number | null;
  strain: number | null;
  sleepPct: number | null;
  hrvMs: number | null;
  rhrBpm: number | null;
};

type PulseWidgetNative = {
  applySnapshot(payload: NativeWidgetPayload): boolean;
};

const PulseWidget = requireOptionalNativeModule<PulseWidgetNative>("PulseWidget");

export function applyNativeWidgetSnapshot(payload: NativeWidgetPayload): void {
  try {
    PulseWidget?.applySnapshot(payload);
  } catch {
    // Safe fallback if native module isn't linked yet
  }
}
