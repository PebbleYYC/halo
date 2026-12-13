// Home `/` (spec §7.1), ported from the web's src/app/(app)/(home)/page.tsx, as the mockups' iOS Today: the plain grouped
// ground like every other tab, the floating bar (a Liquid Glass streak
// capsule and the profile button over the page), the date eyebrow and the "Today" large title that folds into the bar
// as the page scrolls, then the rings hero, the coach, Pinned and the day's cards (sections.tsx).
//
// The page is the glass's backdrop: the scroll view and the bar's scroll edge sit inside one GlassTarget and
// the bar is its overlay, so the glass bends what is under it. The scroll offset lives on the UI thread (Reanimated):
// the large title's fold, the inline title, the scroll edge and the cards that rise as they scroll into view all read
// it there, and no JS runs while the page scrolls. Pull to refresh reads the live heart rate first, then syncs.
import { openRoute } from "@/lib/openRoute";
import { useScrollTopOnReselect } from "@/ui/motion/tabReselect";
import { askLocationOnce } from "@/weather/place";
import * as React from "react";
import { ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleAlert } from "lucide-react-native";
import Animated from "react-native-reanimated";
import { RevealScroll, useRevealScroll } from "@/ui/motion/Rise";
import { dayLabel } from "@/lib/format";
import { greeting } from "@/lib/greeting";
import { localMinutes } from "@/lib/time";
import { REVIEW_FROM_MIN } from "@/queries/home";
import { firstName, useMe } from "@/state/me";
import { useNow } from "../health/shells";
import { dayHref, useDay } from "@/lib/day";
import { getHealthHub, getHome, getRecovery, getSleep, getStrain, getTrends } from "@/queries";
import { getJournal } from "@/queries/journal";
import { getLog } from "@/queries/log";
import { journalKey, journalVersion, logKey } from "@/screens/journal/state";
import { prefetchQuery, useApp, useQuery, useQueryCtx, useQueryStamp, useSyncProgress } from "@/state/app";
import { EmptyState } from "@/ui";
import { useCalm } from "@/ui/calm";
import { BAR_ROW } from "@/ui/components/DetailHeader";
import { useBottomClearance } from "@/ui/components/PageShell";
import { PullToRefresh } from "@/ui/components/PullToRefresh";
import { GlassTarget } from "@/ui/glass";
import { homeKey, useDashboardKeys } from "./dashboard";
import { TopSlot, WeekInReview } from "./sections";
import { TodayBar, TodayTitle } from "./calm";
import { Rise } from "./rise";
import { HomeSkeleton } from "./skeleton";
import { progressLabel, useSyncShell, wearStreak } from "./status";
import { hasData } from "./view";

export default function HomeScreen() {
  const app = useApp();
  const syncProgress = useSyncProgress();
  const router = useRouter();
  const calm = useCalm();
  const insets = useSafeAreaInsets();
  const clearance = useBottomClearance("tabs");
  const { d, today, isToday } = useDay();
  const me = useMe();
  // The greeting's part of the day: checked every 5 minutes, not on every render.
  const now = useNow(5 * 60_000);
  // My Dashboard's saved metrics (null: the default list); the editor's save refetches Home.
  const dashboard = useDashboardKeys();
  // The outlook turns into the day in review at 17:00, so that moment re-reads the day even with no new data.
  // Past midnight but not yet asleep, Today is still the day before: its review stands until you wake.
  const evening = localMinutes(now / 1000, app.timeZone) >= REVIEW_FROM_MIN || app.today !== app.civilToday;
  const home = useQuery((ctx) => getHome(d, ctx, { dashboardKeys: dashboard ?? undefined }), [d, dashboard, evening], `${homeKey(d, dashboard)}:${evening ? "review" : "outlook"}`);
  const streak = useQuery(wearStreak);
  const shell = useSyncShell();
  const [refreshing, setRefreshing] = React.useState(false);
  // Tapping Today in the bar while already on it scrolls back to the top.
  const scrollRef = React.useRef<ScrollView>(null);
  useScrollTopOnReselect(scrollRef);
  // The scroll offset on the UI thread: the title's fold, the bar, and the cards that rise as they scroll into view.
  const { setRef: setScrollRef, y: scrollY } = useRevealScroll(scrollRef);
  const top = insets.top + BAR_ROW;

  const vm = home.data;

  // Headache risk starts on, set to Location: the first Today with numbers asks for approximate location once, then
  // syncs so the weather comes in.
  const ready = !!vm;
  React.useEffect(() => {
    if (!ready || app.source === "demo") return;
    void askLocationOnce().then((granted) => (granted ? app.refresh() : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Once Today has its numbers, the other tabs' models are worked out in the background, one at a time with a breath
  // between, so Sleep, Activity, Health, Recovery and Journal open with their numbers ready (the cache's, src/state/app.tsx).
  const qctx = useQueryCtx();
  const stamp = useQueryStamp();
  const warmFor = vm?.isToday ? vm.day : null;
  const demo = app.source === "demo";
  React.useEffect(() => {
    if (!qctx || !warmFor) return;
    const day = warmFor;
    // Journal last, under the journal version of now: a check-in since then simply keys a fresh read.
    const v = journalVersion();
    const jobs: [string, () => Promise<unknown>][] = [
      [`strain:${day}`, () => getStrain(day, qctx)],
      [`sleep:${day}`, () => getSleep(day, qctx)],
      ["healthhub", () => getHealthHub(qctx)],
      [`recovery:${day}`, () => getRecovery(day, qctx)],
      ["trends:hours", () => getTrends("hours", qctx)],
      [journalKey(day, v), () => getJournal(day, qctx)],
      [logKey(day, demo, v), () => getLog(qctx, { demo, day })],
    ];
    let i = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let live = true;
    const next = () => {
      const job = jobs[i++];
      if (!job || !live) return;
      void prefetchQuery(job[0], stamp, job[1]).then(() => {
        if (live) timer = setTimeout(next, 250);
      });
    };
    timer = setTimeout(next, 1200);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [qctx, stamp, warmFor, demo]);
  // While another day loads, the last one stays on screen (the title's spinner says it is loading) and its links keep
  // its own day. It isn't dimmed: faded, the rings' overlapping caps and seams showed through as ghosts.
  const dayLoading = home.loading && !!vm && vm.day !== d;
  const shown = vm?.day ?? d;
  const at = React.useCallback((path: string) => dayHref(path, shown, today), [shown, today]);
  const go = React.useCallback((href: string) => openRoute(href), []);

  const setDay = React.useCallback((day: string) => router.setParams({ d: day === today ? undefined : day }), [router, today]);
  const refresh = () => void app.refresh();
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      // The live heart rate first: it lands within a second, while the full import and rescoring take longer.
      void app.refreshLiveHr();
      await app.refresh();
    } finally {
      setRefreshing(false);
    }
  };

  // The first import: nothing stored for today yet, so the skeleton stands in and says what the sync is doing. A
  // past day with no data keeps its honest reasons while a background refresh runs.
  const importing = app.status === "syncing" && (!vm || (vm.isToday && !hasData(vm)));
  const progress = importing ? (syncProgress ? progressLabel(syncProgress) : "Syncing…") : null;

  // Built only when the day's data changes: the bar's ticks re-render this screen, not the page.
  // Also when the day on screen is not the one asked for and its query failed: the previous day's cards would
  // otherwise sit, undimmed, under the new date with no sign anything went wrong.
  const error = !vm || vm.day !== d ? home.error : null;
  const timeZone = app.timeZone;
  const retry = app.refresh;
  const content = React.useMemo(() => {
    if (error) return <EmptyState icon={CircleAlert} body={`Home couldn’t load. ${error.message}`} action={{ label: "Retry", onPress: () => void retry() }} />;
    if (!vm || importing) return <HomeSkeleton progress={progress} go={go} />;
    const slot = { vm, timeZone, at, go };
    return (
      <>
        {/* Today: the summary. Sleep, Activity and Health hold each in full; every card here leads to its tab. */}
        <TopSlot {...slot} />
        <Rise index={9}>
          <WeekInReview {...slot} />
        </Rise>
      </>
    );
  }, [error, vm, importing, progress, go, timeZone, at, retry]);

  return (
    <View style={{ flex: 1, backgroundColor: calm.ground }}>
      <GlassTarget
        style={{ flex: 1 }}
        overlay={
          <TodayBar
            y={scrollY}
            title={dayLabel(d, today)}
            // Hidden on past days: the streak runs to today.
            streak={isToday ? (streak.data ?? null) : null}
            sync={{ status: shell.status, now: shell.now, onPress: refresh }}
            onAvatar={() => router.navigate("/more")}
            onStreak={() => router.push("/streak")}
          />
        }
      >
        <PullToRefresh refreshing={refreshing} onRefresh={onRefresh} y={scrollY} top={top}>
          <Animated.ScrollView
            ref={setScrollRef}
            scrollEventThrottle={16}
            overScrollMode="never"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: top, paddingBottom: clearance }}
          >
            <TodayTitle y={scrollY} day={d} today={today} firstDay={app.sync.firstDay} loading={dayLoading} onChange={setDay} greeting={greeting(now / 1000, app.timeZone, firstName(me.name))} />
            <RevealScroll.Provider value={scrollY}>
              <View style={{ gap: 12, marginTop: 10 }}>{content}</View>
            </RevealScroll.Provider>
          </Animated.ScrollView>
        </PullToRefresh>
      </GlassTarget>
    </View>
  );
}

