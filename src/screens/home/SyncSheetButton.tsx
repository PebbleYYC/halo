// The bar's sync status, shared by every page frame (TabShell, MoreShell): a tap opens a sheet with the last sync, why
// the last run failed (this session's or a background run's), and Sync now.
import * as React from "react";
import { View } from "react-native";
import { useApp } from "@/state/app";
import { BottomSheet, Button, SyncStatus, syncView, Txt } from "@/ui";
import { useSyncShell } from "./status";
import { syncFailureLine } from "./syncShell";

export function SyncSheetButton({ hideText = false }: { hideText?: boolean }) {
  const app = useApp();
  // Today's rules (useSyncShell): amber after 2 h without a sync, red when the last run failed.
  const { status, now } = useSyncShell();
  const [open, setOpen] = React.useState(false);
  const view = syncView(status, now);
  const failed = syncFailureLine(app);
  return (
    <>
      <SyncStatus status={status} now={now} onPress={() => setOpen(true)} hideText={hideText} />
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={app.source === "demo" ? "Demo data" : app.source === "google" ? "Google Health" : "Health Connect"}
        footer={
          <Button size="sheet" disabled={view.syncing} onPress={() => void app.refresh()}>
            {view.syncing ? "Syncing…" : "Sync now"}
          </Button>
        }
      >
        <View style={{ gap: 8 }}>
          <Txt role="body">{view.line}</Txt>
          {failed && <Txt role="caption">{failed}</Txt>}
        </View>
      </BottomSheet>
    </>
  );
}
