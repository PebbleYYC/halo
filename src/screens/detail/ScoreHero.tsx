// The score hero of Recovery, Strain and Live workout, as Apple Health's highlighted card: one big Activity ring in the
// score's colour on a card lit by a soft pool of that colour, the number rolling into place in its middle (a small grey
// unit beside it) with the band word under it in the colour, then one line that explains the day. Strain's ring runs
// 0-21 with the Strain Target a stronger stretch of its track and a tick at each end. The ring sweeps in on its
// spring, the digits roll and the glow blooms with them, all on the UI thread; Reduce motion shows the end state.
import * as React from "react";
import { View } from "react-native";
import { Flame, HeartPulse, Moon } from "lucide-react-native";
import { BAND_WORD, DATA_COLORS, recoveryBand } from "@/lib/bands";
import { dialAriaLabel, formatValue } from "@/lib/format";
import { useRebuilding } from "@/lib/rebuilding";
import { reasonCopy, type MetricTag, type ReasonCode } from "@/lib/reasons";
import { alpha } from "@/lib/utils";
import { Txt, useTheme } from "@/ui";
import { useCalm, type CalmPalette } from "@/ui/calm";
import { font } from "@/ui/fonts";
import { ActivityRings, RING_LAND_MS, RollingNumber, type RingSegment } from "@/ui/components/Halo";
import { MetricTags, type TagKind } from "@/ui/components/primitives";
import { HeroField } from "@/ui/motion/HeroField";
import { LinearGradient } from "expo-linear-gradient";
import { REASON_ICON } from "@/ui/components/ReasonPlaceholder";
import { SkeletonText } from "@/ui/components/Skeleton";
import type { Tokens } from "@/ui/theme";
import { HeroHead } from "@/screens/home/controls";
import { GlowCard } from "./ios";
import { strainWord } from "./lines";

/** The ring and its stroke (Apple's tenth of the diameter), the number in its 136 px hole. */
export const HERO_RING = 172;
const RING = HERO_RING;
export const HERO_RING_STROKE = 18;
const STROKE = HERO_RING_STROKE;
/** The hole the number and the field (Sleep's sky, Activity's pulses) share. */
const HOLE = RING - STROKE * 2;
const NUMBER = 54;
const NUMBER_LINE = 58;

/** A Recovery score's fill (the band's system colour) and its readable ink (yellow is a deeper amber as text on white). */
export function recoveryInks(c: Tokens, calm: CalmPalette, value: number): { fill: string; ink: string } {
  const band = recoveryBand(value);
  const fill = c[DATA_COLORS[band === "green" ? "recovery-green" : band === "yellow" ? "recovery-yellow" : "recovery-red"].fill];
  const ink = band === "green" ? calm.tintInk.mint : band === "yellow" ? calm.tintInk.sand : c.recoveryRedText;
  return { fill, ink };
}

export type ScoreHeroProps = {
  variant: "recovery" | "strain" | "sleep";
  /** Under the number in the score's colour, in place of the band word (Sleep: the time asleep). */
  word?: string | null;
  /** The head's top right, in place of "So far" (Sleep: the night's bed and wake times). */
  note?: string | null;
  value: number | null;
  reason?: ReasonCode | null;
  nightsLeft?: number;
  provisional?: boolean;
  tags?: MetricTag[];
  extraTags?: TagKind[];
  /** Strain only: the Strain Target on the 0-21 ring. */
  target?: readonly [number, number] | null;
  /** The score's name for the spoken label ("Recovery", "Day strain"). */
  label?: string;
  /** The one line under the ring that explains the day (the insight). */
  sentence?: string | null;
  loading?: boolean;
  /** More under the sentence (a small row of numbers). */
  children?: React.ReactNode;
};

export function ScoreHero({ variant, value, reason, nightsLeft, provisional, tags, extraTags, target, label, sentence, loading, word: wordProp, note, children }: ScoreHeroProps) {
  const { c, scheme } = useTheme();
  const calm = useCalm();
  // Subscribed so the reason line follows a rebuild in and out, whether or not the day's query has run again.
  useRebuilding();
  const strain = variant === "strain";
  const sleep = variant === "sleep";
  const max = strain ? 21 : 100;
  const empty = value === null;
  const name = label ?? (strain ? "Strain" : sleep ? "Sleep" : "Recovery");
  const inks = strain ? { fill: c.strain, ink: calm.tintInk.peach } : sleep ? { fill: c.sleep, ink: calm.tintInk.lavender } : value === null ? { fill: c.recoveryGreen, ink: calm.tintInk.mint } : recoveryInks(c, calm, value);
  // Sleep's hole is a night sky with white stars. The dark card is the night already; on the light card the hole gets
  // its own deep indigo, so the number and time in it turn light.
  const night = sleep && scheme !== "dark";
  const numberInk = night ? "#ffffff" : calm.ink;
  const unitInk = night ? "rgba(255,255,255,0.7)" : calm.sub;
  const wordInk = night ? "#c9c7ff" : inks.ink;
  const word = empty ? null : wordProp !== undefined ? wordProp : strain ? strainWord(value) : sleep ? null : BAND_WORD[recoveryBand(value)];
  const text = formatValue(strain ? "decimal1" : "int", value);
  const why = empty ? reasonCopy(reason, nightsLeft) : null;
  const ReasonIcon = why ? REASON_ICON[why.code] : null;
  const frac = empty || loading ? null : Math.min(Math.max(value, 0), max) / max;
  // The Strain Target: a stronger stretch of the track with a tick at each end, over the arc.
  const segments: RingSegment[] = [];
  const ticks: number[] = [];
  if (strain && target) {
    const lo = Math.min(Math.max(target[0], 0), max);
    const hi = Math.min(Math.max(target[1], lo), max);
    segments.push({ from: lo / max, to: hi / max, color: alpha(inks.fill, 0.42) });
    ticks.push(lo / max, hi / max);
  }
  const aria = dialAriaLabel({
    variant: strain ? "strain" : "recovery",
    label: name,
    value,
    valueText: text,
    unit: strain ? undefined : "%",
    provisional,
    reasonText: why?.long,
    bandWord: strain || sleep || empty ? undefined : (word ?? undefined),
    target: strain ? target : undefined,
    soFar: extraTags?.includes("so_far"),
  });
  const glow = loading || empty ? null : inks.fill;
  const soFar = !loading && !!extraTags?.includes("so_far");
  const otherTags = extraTags?.filter((t) => t !== "so_far");
  return (
    <GlowCard color={glow} padding={16} gap={14} style={{ alignSelf: "stretch", alignItems: "center" }}>
      {/* The head every lead card has: what the number is, in its colour; "So far" beside it for a day still running. */}
      <HeroHead
        icon={strain ? Flame : sleep ? Moon : HeartPulse}
        ink={inks.ink}
        title={name}
        right={
          note || soFar ? (
            <Txt size={13} lineHeight={18} style={{ color: calm.sub }}>
              {note ?? "So far"}
            </Txt>
          ) : undefined
        }
      />
      <View accessible accessibilityRole="image" accessibilityLabel={aria}>
        <ActivityRings size={RING} stroke={STROKE} motionKey={`hero:${variant}`} rings={[{ progress: frac, color: inks.fill, track: alpha(inks.fill, 0.18), segments, ticks, tickColor: alpha(calm.ink, 0.85) }]}>
          {night && !loading && !empty ? (
            <LinearGradient pointerEvents="none" colors={["#1b1a47", "#2f2c86"]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ position: "absolute", width: HOLE, height: HOLE, borderRadius: HOLE / 2 }} />
          ) : null}
          {/* Sleep's sky and Activity's pulses, under the number: they arrive with the ring and settle (HeroField). */}
          {!loading && !empty && (sleep || strain) ? <HeroField kind={sleep ? "stars" : "wave"} size={HOLE} color={sleep ? (night ? "#ffffff" : calm.ink) : inks.fill} /> : null}
          {loading ? (
            <SkeletonText role="valueHero" size={NUMBER} lineHeight={NUMBER_LINE} chars={2.4} />
          ) : empty ? (
            ReasonIcon ? <ReasonIcon size={30} color={calm.faint} strokeWidth={1.75} /> : <Txt size={34} lineHeight={40} style={[font.numberAt(34), { color: calm.faint }]}>--</Txt>
          ) : (
            <View style={{ alignItems: "center" }}>
              <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
                <RollingNumber text={text} lineHeight={NUMBER_LINE} duration={RING_LAND_MS} style={[font.numberAt(NUMBER, 800), { color: numberInk, letterSpacing: -1.5 }]} />
                {!strain && (
                  <Txt size={22} lineHeight={28} weight={700} style={{ color: unitInk, marginLeft: 1, marginBottom: 8 }}>
                    %
                  </Txt>
                )}
              </View>
              {word && (
                <Txt size={15} lineHeight={20} weight={600} align="center" style={{ color: wordInk, marginTop: -2 }}>
                  {word}
                </Txt>
              )}
            </View>
          )}
        </ActivityRings>
      </View>
      {!loading && why && (
        <View style={{ alignItems: "center", gap: 2, paddingHorizontal: 8 }}>
          <Txt size={16} lineHeight={21} weight={600} align="center" style={{ color: calm.ink }}>
            {why.code === "no_data" ? why.long : why.short}
          </Txt>
          {why.code !== "no_data" && why.long !== why.short && (
            <Txt size={15} lineHeight={20} align="center" style={{ color: calm.sub }}>
              {why.long}
            </Txt>
          )}
        </View>
      )}
      {!loading && !empty && sentence ? (
        // The day's verdict is the point of the card: full-strength text a size up, so it never reads like the small
        // grey notes (Provisional, So far) around it.
        <Txt size={17} lineHeight={23} weight={500} align="center" style={{ color: calm.ink, paddingHorizontal: 8 }}>
          {sentence}
        </Txt>
      ) : null}
      {!loading && (provisional || tags?.length || otherTags?.length) ? <MetricTags provisional={!empty && provisional} tags={empty ? undefined : tags} extra={otherTags} /> : null}
      {children}
    </GlowCard>
  );
}

/** The hero's loading shape: the card, the ring's track in the score's hue and a bar where the number goes. */
export function ScoreHeroSkeleton({ variant }: { variant: "recovery" | "strain" }) {
  return <ScoreHero variant={variant} value={null} loading />;
}
