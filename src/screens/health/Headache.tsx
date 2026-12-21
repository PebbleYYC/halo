// Headache risk `/health/headache`: today's level and why, tomorrow's from the forecast, pressure from yesterday to
// tomorrow, and which triggers your logged headaches follow. Weather from Open-Meteo (CC BY 4.0).
import * as React from "react";
import { Linking, Pressable, View, type LayoutChangeEvent } from "react-native";
import { useRouter, type Href } from "expo-router";
import Svg, { Line, Polyline } from "react-native-svg";
import { getHeadache, type HeadacheRisk, type HeadacheVM } from "@/queries/headache";
import { useApp, useQuery } from "@/state/app";
import { useWeatherSettings } from "@/state/weather";
import { SectionShell, Skeleton, SkeletonText, Txt, useTheme } from "@/ui";
import type { InfoContent } from "@/ui/components/InfoButton";
import { useCalm, type CalmTint } from "@/ui/calm";
import { Card } from "@/ui/components/Card";
import { Grouped, Sentence } from "@/screens/detail/calmKit";
import { DetailScreen, LoadError } from "@/screens/detail/DetailScreen";
import { useBack, useRefresh } from "@/screens/detail/nav";
import { CalmButton } from "@/screens/settings/calmKit";
import { askLocation } from "@/weather/place";
import type { RiskLevel, TriggerKey, TriggerLink, Verdict } from "@/weather/risk";
import { DATA_COLORS, STRESS_COLOR, STRESS_WORD } from "@/lib/bands";
import type { ColorToken } from "@/ui/theme";

/** The same Low, Medium and High as Stress, in Stress's colours (blue, purple, orange); `tint` is the nearest card
 *  tint for icons. */
export const LEVEL: Record<RiskLevel, { word: string; color: ColorToken; tint: CalmTint }> = {
  low: { word: STRESS_WORD.low, color: DATA_COLORS[STRESS_COLOR.low].text, tint: "sky" },
  medium: { word: STRESS_WORD.medium, color: DATA_COLORS[STRESS_COLOR.medium].text, tint: "lavender" },
  high: { word: STRESS_WORD.high, color: DATA_COLORS[STRESS_COLOR.high].text, tint: "peach" },
};

const INFO: InfoContent = {
  title: "About headache risk",
  body:
    "Halo estimates your chance of a headache from the weather and your own day. Day-to-day pressure changes are the best-studied weather trigger, with high humidity and sudden temperature or wind changes also linked; short sleep, low Recovery, stress and alcohol lower the threshold. Weather affects some people and not others, so log your headaches in the Journal (Symptoms › Headache) and Halo will show which triggers yours follow (pressure drops and rises, high or low pressure, humidity, temperature and wind changes, short sleep, stress, alcohol) and count those a point more. Weather data by Open-Meteo.com (CC BY 4.0). Only your location rounded to about 10 km is sent to it.",
};

function RiskBlock({ risk, label }: { risk: HeadacheRisk; label: string }) {
  const c = useCalm();
  const { c: theme } = useTheme();
  const l = LEVEL[risk.level];
  return (
    <View accessible accessibilityLabel={`${label}: ${l.word}. ${risk.reasons.join(". ")}`} style={{ gap: 8 }}>
      <Txt size={13} lineHeight={18} weight={600} style={{ color: c.sub }}>
        {label.toUpperCase()}
      </Txt>
      <Txt size={34} lineHeight={41} weight={700} style={{ color: theme[l.color] }}>
        {l.word}
      </Txt>
      {risk.reasons.length ? (
        risk.reasons.map((r) => (
          <Txt key={r} size={15} lineHeight={20} style={{ color: c.ink }}>
            {`• ${r}`}
          </Txt>
        ))
      ) : (
        <Txt size={15} lineHeight={20} style={{ color: c.sub }}>
          Steady weather, and nothing in your day that lowers the threshold.
        </Txt>
      )}
    </View>
  );
}

/** Hourly pressure, yesterday through tomorrow, with now marked. */
function PressureChart({ hours, nowHour }: { hours: HeadacheVM["hours"]; nowHour: string }) {
  const c = useCalm();
  const [w, setW] = React.useState(0);
  const H = 120;
  if (hours.length < 2) return <Sentence>No pressure readings yet.</Sentence>;
  const vals = hours.map((h) => h.hPa);
  const lo = Math.floor(Math.min(...vals) - 1);
  const hi = Math.ceil(Math.max(...vals) + 1);
  const x = (i: number) => (i / (hours.length - 1)) * w;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const nowIdx = hours.findIndex((h) => h.t.slice(0, 13) === nowHour);
  const first = hours[0].hPa;
  const last = hours[hours.length - 1].hPa;
  return (
    <View style={{ gap: 8 }}>
      <View onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))} accessible accessibilityLabel={`Pressure from ${Math.round(first)} to ${Math.round(last)} hectopascals between yesterday and tomorrow`} style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            {nowIdx > 0 && <Line x1={x(nowIdx)} x2={x(nowIdx)} y1={0} y2={H} stroke={c.line} strokeWidth={1} strokeDasharray="3 4" />}
            <Polyline points={hours.map((h, i) => `${x(i)},${y(h.hPa)}`).join(" ")} fill="none" stroke={c.vivid.sky[0]} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {["Yesterday", "Today", "Tomorrow"].map((t) => (
          <Txt key={t} size={12} lineHeight={16} style={{ color: c.sub }}>
            {t}
          </Txt>
        ))}
      </View>
      <Txt size={13} lineHeight={18} style={{ color: c.sub }}>{`${lo}–${hi} hPa`}</Txt>
    </View>
  );
}

/** Today's card while the query runs: the label, the level word and two reasons, at their real line heights. */
function RiskSkeleton() {
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ gap: 8 }}>
      <SkeletonText size={13} lineHeight={18} width={192} />
      <SkeletonText size={34} lineHeight={41} chars={6} />
      <SkeletonText size={15} lineHeight={20} width="80%" />
      <SkeletonText size={15} lineHeight={20} width="60%" />
    </View>
  );
}

/** The Pressure card while the query runs: the plot at its height, the three day names and the range line. */
function PressureSkeleton() {
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ gap: 8 }}>
      <Skeleton style={{ height: 120 }} />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {[0, 1, 2].map((i) => (
          <SkeletonText key={i} size={12} lineHeight={16} chars={8} />
        ))}
      </View>
      <SkeletonText size={13} lineHeight={18} chars={12} />
    </View>
  );
}

const TRIGGER: Record<TriggerKey, string> = {
  pressure_drop: "Pressure drops",
  pressure_rise: "Pressure rises",
  high_pressure: "High pressure",
  low_pressure: "Low pressure",
  humidity: "Humid days",
  temp_swing: "Temperature swings",
  wind_jump: "Wind picking up",
  short_sleep: "Short sleep",
  stress: "High stress",
  alcohol: "Alcohol the day before",
};
const VERDICT: Record<Verdict, string> = { more: "Linked", unclear: "Not clear", no_link: "No link" };

function listText(words: string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function TriggerRow({ link }: { link: TriggerLink }) {
  const c = useCalm();
  const { c: theme } = useTheme();
  const detail = `${link.hits} ${link.hits === 1 ? "headache" : "headaches"} on ${link.onDays} such days${link.ratio != null && link.hits > 0 ? `, ${link.ratio.toFixed(1)}× your usual rate` : ""}`;
  return (
    <View accessible accessibilityLabel={`${TRIGGER[link.key]}: ${VERDICT[link.verdict]}. ${detail}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt size={15} lineHeight={20} style={{ color: c.ink }}>
          {TRIGGER[link.key]}
        </Txt>
        <Txt size={13} lineHeight={18} style={{ color: c.sub }}>
          {detail}
        </Txt>
      </View>
      <Txt size={15} lineHeight={20} weight={600} style={{ flexShrink: 0, color: link.verdict === "more" ? theme[LEVEL.high.color] : c.sub }}>
        {VERDICT[link.verdict]}
      </Txt>
    </View>
  );
}

function PatternView({ p }: { p: NonNullable<HeadacheVM["pattern"]> }) {
  const c = useCalm();
  if (p.kind === "not_enough")
    return <Sentence>{`Log headaches in the Journal (Log › Symptoms › Headache). After ${p.needed} (you have ${p.headacheDays}), Halo shows which triggers yours follow.`}</Sentence>;
  const linked = p.links.filter((l) => l.verdict === "more").map((l) => TRIGGER[l.key].toLowerCase());
  const summary = !p.links.length
    ? `Not enough days of each trigger yet to compare your ${p.headacheDays} logged headaches.`
    : linked.length
      ? `Your headaches follow ${listText(linked)}. Halo counts ${linked.length === 1 ? "it" : "them"} a point more in your risk.`
      : p.links.every((l) => l.verdict === "no_link")
        ? `Across ${p.headacheDays} logged headaches, none of these makes a difference for you so far.`
        : `Nothing stands out yet across ${p.headacheDays} logged headaches. More logs will settle it.`;
  const levels = p.links.some((l) => l.key === "high_pressure" || l.key === "low_pressure");
  return (
    <View style={{ gap: 8 }}>
      <Sentence>{summary}</Sentence>
      {p.links.length > 0 && (
        <Grouped>
          {p.links.map((l) => (
            <TriggerRow key={l.key} link={l} />
          ))}
        </Grouped>
      )}
      {levels && (
        <Txt size={13} lineHeight={18} style={{ color: c.sub }}>
          High and low pressure mean your own top and bottom fifth of days, since pressure depends on altitude.
        </Txt>
      )}
    </View>
  );
}

function Missing({ vm }: { vm: HeadacheVM }) {
  const c = useCalm();
  const router = useRouter();
  const app = useApp();
  const s = useWeatherSettings();
  if (!vm.enabled)
    return (
      <Card padding={16} style={{ gap: 10 }}>
        <Sentence>Headache risk is off.</Sentence>
        <CalmButton variant="secondary" size="md" onPress={() => router.push("/settings?s=headache" as Href)}>
          Turn it on in Settings
        </CalmButton>
      </Card>
    );
  return (
    <Card padding={16} style={{ gap: 10 }}>
      <Txt size={15} lineHeight={20} style={{ color: c.ink }}>
        {vm.missing === "place"
          ? s.source === "city"
            ? "Choose your city in Settings to get the weather."
            : "Allow approximate location so Halo can get your local weather."
          : "Getting the weather. Pull to refresh in a moment."}
      </Txt>
      {vm.missing === "place" && s.source === "location" && (
        <CalmButton
          size="md"
          onPress={async () => {
            if ((await askLocation()) === "granted") void app.refresh();
          }}
        >
          Allow location
        </CalmButton>
      )}
      <CalmButton variant="secondary" size="md" onPress={() => router.push("/settings?s=headache" as Href)}>
        {s.source === "city" ? "Choose a city" : "Use a city instead"}
      </CalmButton>
    </Card>
  );
}

export default function HeadacheScreen() {
  const onBack = useBack("/health");
  const { refreshing, onRefresh, retry } = useRefresh();
  const { data: vm, error } = useQuery((ctx) => getHeadache(ctx), [], "headache");
  const c = useCalm();
  const common = { title: "Headache risk", info: INFO, onBack, refreshing, onRefresh } as const;
  if (error && !vm) return <DetailScreen {...common} primary={<LoadError onRetry={retry} />} />;
  if (!vm)
    return (
      <DetailScreen
        {...common}
        primary={
          <SectionShell variant="card" title="Today">
            <RiskSkeleton />
          </SectionShell>
        }
        secondary={[
          <SectionShell key="pressure" variant="card" title="Pressure">
            <PressureSkeleton />
          </SectionShell>,
        ]}
      />
    );
  if (!vm.today) return <DetailScreen {...common} primary={<Missing vm={vm} />} />;
  return (
    <DetailScreen
      {...common}
      subtitle={vm.place ?? undefined}
      primary={
        <SectionShell variant="card" title="Today">
          <RiskBlock risk={vm.today} label="From the weather and your day" />
        </SectionShell>
      }
      secondary={[
        vm.tomorrow ? (
          <SectionShell key="tomorrow" variant="card" title="Tomorrow">
            <RiskBlock risk={vm.tomorrow} label="From the forecast" />
          </SectionShell>
        ) : null,
        <SectionShell key="pressure" variant="card" title="Pressure">
          <PressureChart hours={vm.hours} nowHour={vm.nowHour} />
        </SectionShell>,
        vm.pattern ? (
          <SectionShell key="pattern" variant="card" title="Your pattern">
            <PatternView p={vm.pattern} />
          </SectionShell>
        ) : null,
        <View key="credit" style={{ paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => void Linking.openURL("https://open-meteo.com/").catch(() => {})}
            accessibilityRole="link"
            style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", alignSelf: "flex-start", maxWidth: "100%", opacity: pressed ? 0.5 : 1 })}
          >
            <Txt size={13} lineHeight={18} style={{ color: c.teal }}>
              Weather data by Open-Meteo.com (CC BY 4.0)
            </Txt>
          </Pressable>
          <Txt size={13} lineHeight={18} style={{ color: c.sub }}>
            Only your location rounded to about 10 km is sent.
          </Txt>
        </View>,
      ].filter(Boolean) as React.ReactElement[]}
    />
  );
}
