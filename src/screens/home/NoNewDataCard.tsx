// Today's "No new data" notice: syncs still run, but no heart rate has come in for 6 hours (the band hasn't synced to
// its app, or Halo lost its permission). Says what to check, and goes once the next import brings new data. The
// notification of the same name is decide.ts's.
import * as React from "react";
import { CloudOff } from "lucide-react-native";
import { dataGap, isOwnData, lastDataWords, noDataCheck } from "@/background/decide";
import { useApp, useQuery } from "@/state/app";
import { Txt } from "@/ui";
import { useCalm } from "@/ui/calm";
import { HomeCard } from "./controls";

export function NoNewDataCard({ onOpen }: { onOpen: () => void }) {
  const c = useCalm();
  const app = useApp();
  const { data } = useQuery(async (ctx) => {
    const from = dataGap(ctx.now, (await ctx.store.hrBounds())?.last);
    return from == null ? null : { from, now: ctx.now, timeZone: ctx.timeZone };
  }, [], "data-gap");
  if (!data || !isOwnData(app.source)) return null;
  const title = "No new data";
  const body = `No new heart rate ${lastDataWords(data.from, data.now, data.timeZone)}. ${noDataCheck(app.source)}`;
  return (
    <HomeCard icon={CloudOff} title={title} onPress={onOpen} accessibilityLabel={`${title}. ${body} Opens data source settings.`} gap={8}>
      <Txt size={15} lineHeight={20} style={{ color: c.ink }}>
        {body}
      </Txt>
    </HomeCard>
  );
}
