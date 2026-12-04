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
  clearSnapshot?(): boolean;
};

const PulseWidget = requireOptionalNativeModule<PulseWidgetNative>("PulseWidget");

export function applyNativeWidgetSnapshot(payload: NativeWidgetPayload): void {
  try {
    PulseWidget?.applySnapshot?.(payload);
  } catch {
    // Never crash JS thread if native widget bridge fails
  }
}

export function clearNativeWidgetSnapshot(): void {
  try {
    if (PulseWidget?.clearSnapshot) {
      PulseWidget.clearSnapshot();
    } else {
      PulseWidget?.applySnapshot?.({
        hasData: false,
        day: "--",
        energyPct: null,
        recoveryPct: null,
        strain: null,
        sleepPct: null,
        hrvMs: null,
        rhrBpm: null,
      });
    }
  } catch {
    // Ignore native bridge errors on clear
  }
}
