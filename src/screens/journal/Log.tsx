// Journal's Log (spec §11 LG1), ported from the web's src/app/(app)/journal/Log.tsx, in the iOS look: one tile per
// thing to log (two to a row, each its icon square and name, water's and food's totals beside the square; a press
// settles and dims it), each opening its sheet (iOS's, with "Add" in its bar, like Health's Add Data), and what was
// logged lately as an inset grouped list.
//
// mobile: entries stay on the phone (queries/log.ts), so there is no Google access to check and no Reconnect state;
// the sheets' subtitle and the note under the tiles say where entries go. Time and date fields are typed
// ("2026-10-07 14:30", "2026-10-07"): the app ships no native date picker. Food has a sheet of its own
// (src/screens/nutrition/FoodSheet.tsx): a photo or a few words estimated by the person's AI provider, or typed in.
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { CalendarHeart, Droplet, FlaskConical, HeartPulse, Layers, PenLine, PersonStanding, Pill, Scale, Smile, Thermometer, Trash2, Utensils, type LucideIcon } from "@/ui/icons";
import { dayHref } from "@/lib/day";
import { DAY, FORMATS, formatDay } from "@/lib/format";
import { flOzToMl, mlToFlOz } from "@/lib/units";
import { CYCLE_SYMPTOMS, FLOWS, KIND_LABEL, LOG_KINDS, MOODS, OVULATION_RESULTS, SEVERITIES, SYMPTOMS, VALENCES, WATER_STEPS, WATER_STEPS_FL_OZ, type Dose, type LogKind, type LoggedEntry, type LogType, type LogVM } from "@/queries/log";
import { useUnits } from "@/state/units";
import { BottomSheet, Skeleton, Txt } from "@/ui";
import { usePress, usePressStyle } from "@/ui/components/press";
import { CalmButton, IconTile, LIST_RADIUS, Num, SectionLabel, Sentence, useCalm, type CalmTint } from "../settings/calmKit";
import { deleteLogEntry, logEntry, type LogInput } from "./actions";
import { useActionCtx } from "./AddBehaviour";
import { Chips, ConfirmDialog, DialogAction, ErrorAlert, Field, TextField, toast } from "./controls";
import { EMPTY, toInput, wallNow, type Form } from "./forms";
import { bumpJournal } from "./state";
import { DoseEditor } from "./DoseEditor";
import { medicineTag } from "@/lib/medicine";
import { TimeStepper } from "./TimeStepper";
import { useMedicines } from "@/state/medicines";
import { useApp } from "@/state/app";
import { FoodSheet, foodRequest, type FoodRequest } from "../nutrition/FoodSheet";
import { LogAnythingSheet } from "./LogAnything";
import { wall } from "@/lib/time";

const ICON: Record<LogKind, LucideIcon> = {
  water: Droplet,
  food: Utensils,
  weight: Scale,
  spo2: HeartPulse,
  medicine: Pill,
  mood: Smile,
  symptoms: Thermometer,
  period: CalendarHeart,
  ovulation: FlaskConical,
};
/** Each kind's pastel: nutrition sand, body sand, blood oxygen and the cycle rose (heart), mood lavender (stress). */
const TINT: Record<LogKind, CalmTint> = {
  water: "sky",
  food: "sand",
  weight: "sand",
  spo2: "rose",
  medicine: "mint",
  mood: "lavender",
  symptoms: "peach",
  period: "rose",
  ovulation: "lavender",
};
const TYPE_ICON: Record<LogType, LucideIcon> = {
  "hydration-log": Droplet,
  "nutrition-log": Utensils,
  weight: Scale,
  "body-fat": Scale,
  "oxygen-saturation": HeartPulse,
  moods: Smile,
  symptoms: Thermometer,
  "menstrual-period": CalendarHeart,
  "ovulation-test": FlaskConical,
  medication: Pill,
};
const TYPE_TINT: Record<LogType, CalmTint> = {
  "hydration-log": "sky",
  "nutrition-log": "sand",
  weight: "sand",
  "body-fat": "sand",
  "oxygen-saturation": "rose",
  moods: "lavender",
  symptoms: "peach",
  "menstrual-period": "rose",
  "ovulation-test": "lavender",
  medication: "mint",
};

const grouped = (v: number) => FORMATS.grouped(v);

/** A section inside a sheet: a small spaced-caps header over its fields. */
function Section({ title, first, children }: { title: string; first?: boolean; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: first ? 8 : 24, gap: 12 }}>
      <SectionLabel style={{ paddingHorizontal: 4 }}>{title}</SectionLabel>
      {children}
    </View>
  );
}

const TILE_GAP = 10;
const TILE_HEIGHT = 96;
/** A logged entry's band: its title (21) and when (2 + 18). */
const ENTRY_BAND = 41;

const PressableView = Animated.createAnimatedComponent(Pressable);

/** Water's and food's running totals on their tiles: the shown day's amount, in the numeric face (water in ml or fl oz). */
const TOTAL: Partial<Record<LogKind, { unit: string; tint: CalmTint }>> = { water: { unit: "ml", tint: "sky" }, food: { unit: "kcal", tint: "sand" } };

/**
 * One log tile, half the row: a flat card with the kind's icon square and its full label under it (water's and food's
 * running totals beside the square, in bold figures). The label sits right under the square's row, so the two labels
 * of a row start on one line even if one wraps. `unit` overrides the total's (water in fl oz). `past`: the total is a
 * past day's ("on Mon, Nov 28" when spoken), not today's.
 */
function Tile({ kind, today, unit, past, onPress }: { kind: LogKind; today: number | null; unit?: string; past?: string; onPress: () => void }) {
  const c = useCalm();
  const press = usePress();
  const pressed = usePressStyle(press, { dim: 0.85 });
  const base = TOTAL[kind];
  const total = base && { ...base, unit: unit ?? base.unit };
  return (
    <PressableView
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={total ? `${KIND_LABEL[kind]}, ${today ? `${grouped(today)} ${total.unit}` : "none"} ${past ? `on ${past}` : "today"}` : KIND_LABEL[kind]}
      style={[{ flex: 1, minWidth: 0, minHeight: TILE_HEIGHT, borderRadius: 20, backgroundColor: c.card, padding: 14, gap: 10 }, pressed]}
    >
      <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <IconTile icon={ICON[kind]} tint={TINT[kind]} size={34} />
        {total &&
          (today ? (
            <Num value={grouped(today)} unit={total.unit} size={20} color={c.tintInk[total.tint]} />
          ) : (
            <Txt size={13} lineHeight={18} align="right" style={{ color: c.sub, flexShrink: 1 }}>
              {past ? "None" : "None today"}
            </Txt>
          ))}
      </View>
      <Txt size={16} lineHeight={21} weight={600} style={{ color: c.ink }}>
        {KIND_LABEL[kind]}
      </Txt>
    </PressableView>
  );
}

/** The way to the Body map, a tile like the kinds': tap where it hurts on the figure, and it's logged here. */
function MapTile({ onPress }: { onPress: () => void }) {
  const c = useCalm();
  const press = usePress();
  const pressed = usePressStyle(press, { dim: 0.85 });
  return (
    <PressableView
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel="Body map"
      accessibilityHint="Tap where it hurts on the body"
      style={[{ flex: 1, minWidth: 0, minHeight: TILE_HEIGHT, borderRadius: 20, backgroundColor: c.card, padding: 14, gap: 10 }, pressed]}
    >
      <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center" }}>
        <IconTile icon={PersonStanding} tint="peach" size={34} />
      </View>
      <Txt size={16} lineHeight={21} weight={600} style={{ color: c.ink }}>
        Body map
      </Txt>
    </PressableView>
  );
}

/** A one-tap log: a medicine stack, a usual medicine, or water. */
type QuickItem = { key: string; label: string; detail?: string; icon: LucideIcon; tint: CalmTint; inputs: LogInput[]; said: string };

/** "Log anything": a field-shaped button that opens the sheet. */
function AnythingField({ onPress }: { onPress: () => void }) {
  const c = useCalm();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Log anything"
      accessibilityHint="Type what you did, the way you'd say it"
      style={({ pressed }) => ({ minHeight: 50, borderRadius: 25, backgroundColor: c.card, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, marginBottom: 12, opacity: pressed ? 0.7 : 1 })}
    >
      <PenLine size={19} color={c.sub} strokeWidth={2} />
      <Txt size={16} lineHeight={21} numberOfLines={1} style={{ color: c.sub, flex: 1 }}>
        Log anything…
      </Txt>
    </Pressable>
  );
}

/** A one-tap log in the grid, shaped like the other tiles: logs now (a stack, a usual medicine, water). */
function QuickTile({ q, onLog }: { q: QuickItem; onLog: (q: QuickItem) => void }) {
  const c = useCalm();
  const press = usePress();
  const pressed = usePressStyle(press, { dim: 0.85 });
  return (
    <PressableView
      onPress={() => onLog(q)}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`Log ${q.said} now`}
      style={[{ flex: 1, minWidth: 0, minHeight: TILE_HEIGHT, borderRadius: 20, backgroundColor: c.card, padding: 14, gap: 10 }, pressed]}
    >
      <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <IconTile icon={q.icon} tint={q.tint} size={34} />
        {q.detail ? (
          <Txt size={13} lineHeight={18} align="right" numberOfLines={1} style={{ color: c.sub, flexShrink: 1 }}>
            {q.detail}
          </Txt>
        ) : null}
      </View>
      <Txt size={16} lineHeight={21} weight={600} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: c.ink }}>
        {q.label}
      </Txt>
    </PressableView>
  );
}

/** "21:55": a moment's local clock. */
const clockOf = (ts: number, timeZone: string) => wall(ts, timeZone).time.slice(0, 5);

/** Pairs, for the two-column grid (an odd last tile keeps half the row). */
const pairs = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 2) }, (_, i) => xs.slice(i * 2, i * 2 + 2));

export type LogProps = { vm: LogVM; day: string };

/** Journal's Log (spec §11 LG1): one tile per thing to log, each opening its sheet, and what was logged lately. */
export function Log({ vm, day }: LogProps) {
  const c = useCalm();
  const { demo } = vm;
  const actx = useActionCtx();
  const app = useApp();
  // Water and weight are typed and shown in the person's units (Settings › Units) and stored in ml and kg.
  const { units } = useUnits();
  const oz = units.fluid === "floz";
  const waterUnit = oz ? "fl oz" : "ml";
  const waterToday = oz ? mlToFlOz(vm.waterToday) : vm.waterToday;
  // A past day (stepped back to fill it in): its totals, and sheets that open on it at the clock's time.
  const pastDay = day === vm.today ? undefined : formatDay(day, DAY.short);
  const startAt = () => (pastDay ? `${day} ${wallNow(vm.timeZone).slice(11)}` : wallNow(vm.timeZone));
  const steps = oz ? WATER_STEPS_FL_OZ.map((n) => ({ ml: Math.round(flOzToMl(n)), label: n })) : WATER_STEPS.map((n) => ({ ml: n, label: n }));
  // Weight, body fat and blood oxygen feed their metrics, Halo Age and Health Monitor, so they rescore. Water and food
  // feed the water goal and the nutrition numbers, which the screens add up as they read: those screens just read again
  // (no sync or scoring run; the food sheet does the same on save). Other entries are list-only.
  const rescoreIfBody = (type: string) => {
    // A dose answers its medicine's behaviour for the day, which Insights reads after a rescore.
    if (type === "weight" || type === "body-fat" || type === "oxygen-saturation" || type === "medicine" || type === "medication") void app.refresh();
    else if (type === "water" || type === "hydration-log" || type === "food" || type === "nutrition-log") app.dataChanged();
  };
  const [kind, setKind] = React.useState<LogKind | null>(null);
  const [shown, setShown] = React.useState<LogKind>("water");
  const [form, setForm] = React.useState<Form>(EMPTY.water);
  const [at, setAt] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [remove, setRemove] = React.useState<LoggedEntry | null>(null);
  // A logged dose being changed (its time, dose or medicine).
  const [doseEdit, setDoseEdit] = React.useState<Dose | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [anything, setAnything] = React.useState(false);
  // Food's own sheet: one session per opening.
  const [food, setFood] = React.useState<FoodRequest | null>(null);
  const [foodOpen, setFoodOpen] = React.useState(false);

  const open = (k: LogKind) => {
    if (k === "food") {
      setFood(foodRequest(vm.timeZone, null, undefined, startAt()));
      setFoodOpen(true);
      return;
    }
    setShown(k);
    setForm(EMPTY[k]);
    setAt(startAt());
    setError(null);
    setKind(k);
  };
  const shut = () => setKind(null);
  // Opened from Today's quick log (`/journal?log=water`): straight to that log's form, once, then the param is cleared.
  const params = useLocalSearchParams<{ log?: string; med?: string }>();
  const schedules = useMedicines();
  const doseOf = (name: string) => schedules.find((m) => m.name.toLowerCase() === name.trim().toLowerCase())?.dose ?? "";
  const router = useRouter();
  const openMap = () => router.push(dayHref("/health/body", day, vm.today) as Href);
  const openRef = React.useRef(open);
  const doseRef = React.useRef(doseOf);
  React.useEffect(() => {
    openRef.current = open;
    doseRef.current = doseOf;
  });
  React.useEffect(() => {
    const k = params.log;
    if (!k || !(LOG_KINDS as readonly string[]).includes(k)) return;
    const med = k === "medicine" && typeof params.med === "string" ? params.med : null;
    const id = setTimeout(() => {
      openRef.current(k as LogKind);
      // From a medicine reminder: that medicine and its dose, taken now.
      if (med) setForm((f) => ({ ...f, name: med, dose: doseRef.current(med) }));
      router.setParams({ log: undefined, med: undefined });
    }, 0);
    return () => clearTimeout(id);
  }, [params.log, params.med, router]);

  const set = (k: string) => (v: string | string[]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setError(null);
  };

  // A second tap before the first render disables the button would write the entry twice.
  const sending = React.useRef(false);
  const send = async (input: LogInput, close = true) => {
    if (!actx) return setError("Couldn’t save. Try again.");
    if (sending.current) return;
    sending.current = true;
    setSaving(true);
    setError(null);
    const r = await logEntry(actx, input).catch(() => ({ ok: false as const, error: "Couldn’t save. Try again." }));
    sending.current = false;
    setSaving(false);
    if (!r.ok) return setError(r.error);
    if (close) shut();
    toast(demo ? `${KIND_LABEL[input.kind]} saved in Halo (demo)` : `${KIND_LABEL[input.kind]} saved in Halo`);
    bumpJournal();
    rescoreIfBody(input.kind);
  };

  const save = () => {
    const input = toInput(shown, form, at, units);
    if (typeof input === "string") return setError(input);
    void send(input);
  };

  const confirmRemove = async () => {
    if (!remove || !actx) return;
    setRemoving(true);
    const r = await deleteLogEntry(actx, { id: remove.id }).catch(() => ({ ok: false as const, error: "network" }));
    setRemoving(false);
    setRemove(null);
    if (!r.ok) return toast("Couldn’t delete. Try again.");
    toast("Deleted");
    bumpJournal();
    rescoreIfBody(remove.type);
  };

  const medNames = [...new Set([...schedules.map((m) => m.name), ...vm.medicines])];
  // The selected day's entries in the order they happened.
  const timeline = vm.dayEntries;
  // One tap for what's usually logged: each medicine stack (two or more scheduled at one time), then the medicines and
  // the water amount logged most in the last two weeks.
  const quick = React.useMemo<QuickItem[]>(() => {
    const out: QuickItem[] = [];
    const byTime = new Map<string, typeof schedules>();
    for (const m of schedules) for (const t of m.times) byTime.set(t, [...(byTime.get(t) ?? []), m]);
    const stacked = new Set<string>();
    for (const [t, ms] of [...byTime].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (ms.length < 2) continue;
      ms.forEach((m) => stacked.add(m.name.toLowerCase()));
      out.push({ key: `stack-${t}`, label: `${t} stack`, detail: `${ms.length} medicines`, icon: Layers, tint: "mint", inputs: ms.map((m) => ({ kind: "medicine" as const, name: m.name, dose: m.dose || undefined })), said: ms.map((m) => m.name).join(", ") });
    }
    const count = new Map<string, { n: number; input: LogInput; label: string; icon: LucideIcon; tint: CalmTint }>();
    for (const e of vm.recent) {
      if (e.source !== "pulse") continue;
      if (e.type === "medication" && !stacked.has(e.title.toLowerCase())) {
        const k = `med-${e.title.toLowerCase()}`;
        const had = count.get(k);
        // Newest first: the first one seen carries the latest dose.
        if (had) had.n++;
        else count.set(k, { n: 1, input: { kind: "medicine", name: e.title, dose: e.detail === "Taken" ? undefined : e.detail }, label: e.title, icon: Pill, tint: "mint" });
      }
    }
    const usual = [...count.entries()].filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
    for (const [k, v] of usual) out.push({ key: k, label: v.label, detail: "Usual", icon: v.icon, tint: v.tint, inputs: [v.input], said: v.label });
    if (vm.recent.some((e) => e.type === "hydration-log" && e.source === "pulse")) {
      const ml = steps[0].ml;
      out.push({ key: "water", label: `+${steps[0].label} ${waterUnit}`, detail: "Water", icon: Droplet, tint: "sky", inputs: [{ kind: "water", ml }], said: "Water" });
    }
    return out;
  }, [schedules, vm.recent, steps, waterUnit]);
  const logQuick = async (q: QuickItem) => {
    if (!actx || sending.current) return;
    sending.current = true;
    const at = wallNow(vm.timeZone).replace(" ", "T");
    let ok = 0;
    for (const input of q.inputs) {
      const r = await logEntry(actx, { ...input, at } as LogInput).catch(() => ({ ok: false as const, error: "" }));
      if (r.ok) ok++;
    }
    sending.current = false;
    if (!ok) return toast("Couldn’t save. Try again.");
    toast(`Logged ${q.said}`);
    bumpJournal();
    rescoreIfBody(q.inputs[0].kind);
  };

  // When it happened: day and time steppers (a dose's time feeds Insights' timing).
  const timeField = shown !== "period" && <TimeStepper value={at} onChange={setAt} timeZone={vm.timeZone} label={shown === "medicine" ? "Taken" : "Time"} />;
  const numeric = (k: string, label: string, hint: string, opts: { decimal?: boolean; placeholder?: string } = {}) => (
    <Field label={label} hint={hint} style={{ flex: 1 }}>
      <TextField
        value={form[k] as string}
        onChangeText={(t) => set(k)(t)}
        keyboardType={opts.decimal ? "decimal-pad" : "number-pad"}
        autoComplete="off"
        placeholder={opts.placeholder}
        accessibilityLabel={label}
        returnKeyType="done"
        onSubmitEditing={save}
        numeric
      />
    </Field>
  );

  return (
    <>
      <AnythingField onPress={() => setAnything(true)} />
      {/* Two columns of tiles: each kind's sheet, then the one-tap logs (stacks, usual medicines) filling the rows after. */}
      <View accessibilityLabel="Log" style={{ gap: TILE_GAP }}>
        {pairs<LogKind | QuickItem | "map">([...vm.kinds, "map", ...quick]).map((row) => (
          <View key={row.map((t) => (typeof t === "string" ? t : t.key)).join("-")} style={{ flexDirection: "row", gap: TILE_GAP }}>
            {row.map((k) =>
              k === "map" ? (
                <MapTile key="map" onPress={openMap} />
              ) : typeof k === "string" ? (
                <Tile key={k} kind={k} today={k === "water" ? waterToday : k === "food" ? vm.foodToday.kcal : null} unit={k === "water" ? waterUnit : undefined} past={pastDay} onPress={() => open(k)} />
              ) : (
                <QuickTile key={k.key} q={k} onLog={(q) => void logQuick(q)} />
              ),
            )}
            {row.length === 1 && <View style={{ flex: 1 }} />}
          </View>
        ))}
      </View>

      <View style={{ marginTop: 22, gap: 8 }}>
        <SectionLabel>{day === vm.today ? "Today" : formatDay(day, DAY.short)}</SectionLabel>
        {timeline.length === 0 ? (
          <Sentence style={{ paddingHorizontal: 4 }}>{day === vm.today ? "Nothing logged yet today." : "Nothing logged this day."}</Sentence>
        ) : (
          <View accessibilityLabel="Timeline" style={{ borderRadius: LIST_RADIUS, backgroundColor: c.card, overflow: "hidden" }}>
            {timeline.map((e, i) => {
              // Entries read from Health Connect were logged in Fitbit: shown as such, and never deleted from here
              // (Halo doesn't write to Health Connect; they go when they are deleted in Fitbit).
              const external = e.source === "health_connect";
              const whenLine = e.type === "menstrual-period" ? e.day : clockOf(e.ts, vm.timeZone);
              return (
                <React.Fragment key={e.id}>
                  {i > 0 && <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 16 + 30 + 12, backgroundColor: c.line }} />}
                  <View style={{ minHeight: 60, flexDirection: "row", alignItems: "flex-start", gap: 12, paddingLeft: 16, paddingRight: 6, paddingVertical: 10 }}>
                    <View style={{ marginTop: (ENTRY_BAND - 30) / 2 }}>
                      <IconTile icon={TYPE_ICON[e.type]} tint={TYPE_TINT[e.type]} size={30} />
                    </View>
                    <Pressable
                      // A dose opens its editor: when it was taken, the dose, the medicine. A spot from the Body map opens the map.
                      onPress={e.type === "medication" && !external ? () => setDoseEdit(entryDose(e)) : e.onMap ? openMap : undefined}
                      disabled={(e.type !== "medication" || external) && !e.onMap}
                      accessibilityRole={(e.type === "medication" && !external) || e.onMap ? "button" : undefined}
                      accessibilityHint={e.type === "medication" && !external ? "Change the time, dose or medicine" : e.onMap ? "Open the body map" : undefined}
                      style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 2, opacity: pressed ? 0.6 : 1 })}
                    >
                      <Txt size={16} lineHeight={21} style={{ color: c.ink }}>
                        {e.title}
                        <Txt size={15} lineHeight={21} weight={400} style={{ color: c.sub }}>{`  ${e.detail}`}</Txt>
                      </Txt>
                      <Txt size={13} lineHeight={18} style={{ color: (e.type === "medication" && !external) || e.onMap ? c.teal : c.sub, fontVariant: ["tabular-nums"] }}>
                        {external ? `${whenLine} · Logged in Fitbit` : e.type === "medication" ? `${whenLine} · Edit` : e.onMap ? `${whenLine} · Show` : whenLine}
                      </Txt>
                    </Pressable>
                    {external ? (
                      <View style={{ width: 44 }} />
                    ) : (
                      <Pressable
                        onPress={() => setRemove(e)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${e.title.toLowerCase()}, ${e.detail}`}
                        style={({ pressed }) => ({ width: 44, height: 44, marginTop: (ENTRY_BAND - 44) / 2, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.fill : "transparent" })}
                      >
                        <Trash2 size={19} color={c.sub} strokeWidth={2} />
                      </Pressable>
                    )}
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        )}
      </View>

      <LogAnythingSheet
        open={anything}
        onClose={() => setAnything(false)}
        timeZone={vm.timeZone}
        today={vm.today}
        known={vm.medicines}
        onFood={(text, atWall) => {
          setFood(foodRequest(vm.timeZone, null, text, atWall.replace("T", " ")));
          setFoodOpen(true);
        }}
        onSaved={(kinds) => kinds.forEach((k) => rescoreIfBody(k === "behaviour" ? "medicine" : k))}
      />

      <BottomSheet
        open={kind !== null}
        onClose={() => !saving && shut()}
        title={`Log ${KIND_LABEL[shown].toLowerCase()}`}
        description={demo ? "Demo: saved in Halo only" : "Saved in Halo on this phone"}
        done={{ label: saving ? "Saving…" : "Add", onPress: save, disabled: saving }}
        // Symptoms grows while it is open (choosing Headache adds "How bad is the headache?"), and a sheet sized to its
        // content then re-sizes itself, taking no taps until it has settled: the severity could not be chosen for a
        // while after Headache. Opened at its full height, like the check-in (which grows the same way), it only
        // scrolls further.
        size={shown === "symptoms" ? "tall" : "default"}
      >
        {shown === "water" && (
          <>
            <Section title="Add" first>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {steps.map(({ ml, label }) => (
                  <CalmButton key={ml} variant="secondary" on="card" grow disabled={saving} style={{ minHeight: 52, borderRadius: 16 }} onPress={() => void send({ kind: "water", ml, at: at.trim().replace(/\s+/, "T") }, false)} accessibilityLabel={`+${label} ${waterUnit}`}>
                    <Droplet size={20} color={c.tintInk.sky} strokeWidth={1.75} />
                    <Num value={`+${label}`} unit={waterUnit} size={18} />
                  </CalmButton>
                ))}
              </View>
              <View accessible accessibilityLabel={`${pastDay ?? "Today"}: ${grouped(waterToday)} ${waterUnit}`} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 4 }}>
                <Txt size={15} lineHeight={20} style={{ color: c.sub }}>
                  {pastDay ?? "Today"}
                </Txt>
                <Num value={grouped(waterToday)} unit={waterUnit} size={18} color={c.tintInk.sky} />
              </View>
            </Section>
            <Section title="Other amount">
              {oz ? numeric("ml", "Amount", "(fl oz)", { decimal: true, placeholder: "e.g. 12" }) : numeric("ml", "Amount", "(ml)", { placeholder: "e.g. 330" })}
              {timeField}
            </Section>
          </>
        )}

        {shown === "weight" && (
          <Section title="Measurement" first>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {numeric("kg", "Weight", units.weight === "lb" ? "(lb)" : "(kg)", { decimal: true })}
              {numeric("fat", "Body fat", "(%)", { decimal: true, placeholder: "Optional" })}
            </View>
            {timeField}
          </Section>
        )}

        {shown === "spo2" && (
          <Section title="Reading" first>
            {numeric("pct", "Blood oxygen", "(%)", { decimal: true, placeholder: "e.g. 95" })}
            <Sentence style={{ paddingHorizontal: 4 }}>The morning reading from the Fitbit app (Google Health doesn’t share blood oxygen with Health Connect).</Sentence>
            {timeField}
          </Section>
        )}

        {shown === "medicine" && (
          <Section title="Medicine" first>
            {medNames.length > 0 && (
              <Chips
                label="Your medicines"
                options={medNames.map((m) => [m, m] as const)}
                value={form.name as string}
                onChange={(v) => {
                  set("name")(v);
                  // A scheduled medicine brings its dose.
                  const dose = doseOf(String(v));
                  if (dose) set("dose")(dose);
                }}
              />
            )}
            <Field label="Name">
              <TextField value={form.name as string} onChangeText={(t) => set("name")(t)} placeholder="e.g. Melatonin" autoCapitalize="words" maxLength={32} accessibilityLabel="Medicine name" />
            </Field>
            <Field label="Dose" hint="(optional)">
              <TextField value={form.dose as string} onChangeText={(t) => set("dose")(t)} placeholder="e.g. 3 mg" maxLength={40} accessibilityLabel="Dose" returnKeyType="done" onSubmitEditing={save} />
            </Field>
            {timeField}
            <Sentence style={{ paddingHorizontal: 4 }}>The time you take it feeds Insights.</Sentence>
            <Pressable
              onPress={() => {
                // The sheet sits over every screen: close it first, or the page opens behind it.
                shut();
                setTimeout(() => router.push("/settings?s=medicines" as Href), 250);
              }}
              accessibilityRole="link"
              hitSlop={6}
              style={{ paddingHorizontal: 4, minHeight: 44, justifyContent: "center" }}
            >
              <Txt size={15} lineHeight={20} style={{ color: c.teal }}>
                Doses, times and reminders
              </Txt>
            </Pressable>
          </Section>
        )}

        {shown === "mood" && (
          <>
            <Section title="Overall" first>
              <Chips label="Overall" options={VALENCES} value={form.valence as string} onChange={set("valence")} />
            </Section>
            <Section title="Feelings">
              <Chips label="Feelings" options={MOODS} value={form.moods as string[]} onChange={set("moods")} />
            </Section>
            <Section title="When">{timeField}</Section>
          </>
        )}

        {shown === "symptoms" && (
          <>
            <Section title="Symptoms" first>
              <Chips
                label="Symptoms"
                options={SYMPTOMS.filter((s) => vm.kinds.includes("period") || !CYCLE_SYMPTOMS.has(s[0]))}
                value={form.symptoms as string[]}
                onChange={set("symptoms")}
              />
            </Section>
            {/* Asked only for a headache: a dull one and one that stops the day are different things to look back on. */}
            {(form.symptoms as string[]).includes("HEADACHE") && (
              <Section title="How bad is the headache?">
                <Chips label="Headache severity" options={SEVERITIES} value={(form.headache as string) ?? ""} onChange={set("headache")} />
              </Section>
            )}
            <Section title="When">{timeField}</Section>
          </>
        )}

        {shown === "period" && (
          <>
            <Section title="Days" first>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Field label="First day" style={{ flex: 1 }}>
                  <TextField value={form.start as string} onChangeText={(t) => set("start")(t)} placeholder={vm.today} keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="First day" numeric />
                </Field>
                <Field label="Last day" style={{ flex: 1 }}>
                  <TextField value={form.end as string} onChangeText={(t) => set("end")(t)} placeholder={vm.today} keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="Last day" numeric />
                </Field>
              </View>
              <Sentence style={{ paddingHorizontal: 4 }}>Still going? Use today as the last day, and log it again once it ends.</Sentence>
            </Section>
            <Section title="Flow">
              <Chips label="Flow" options={FLOWS} value={form.flow as string} onChange={set("flow")} />
            </Section>
          </>
        )}

        {shown === "ovulation" && (
          <>
            <Section title="Result" first>
              <Chips label="Result" options={OVULATION_RESULTS} value={form.result as string} onChange={set("result")} />
            </Section>
            <Section title="When">{timeField}</Section>
          </>
        )}

        {/* What went wrong, under the fields it is about. */}
        {error ? (
          <View style={{ marginTop: 18 }}>
            <ErrorAlert>{error}</ErrorAlert>
          </View>
        ) : null}
      </BottomSheet>

      {food && (
        <FoodSheet key={food.id} request={food} open={foodOpen} onClose={() => setFoodOpen(false)} today={vm.foodToday} todayLabel={pastDay} overviewLink />
      )}

      <BottomSheet open={!!doseEdit} onClose={() => setDoseEdit(null)} title={doseEdit ? doseEdit.name : "Dose"} description="When you took it">
        {doseEdit && (
          <DoseEditor
            key={doseEdit.id}
            actx={actx}
            dose={doseEdit}
            name={doseEdit.name}
            day={vm.today}
            timeZone={vm.timeZone}
            onCancel={() => setDoseEdit(null)}
            onDone={() => {
              setDoseEdit(null);
              toast("Dose updated");
              bumpJournal();
              rescoreIfBody("medication");
            }}
          />
        )}
      </BottomSheet>
      <ConfirmDialog
        open={remove !== null}
        onClose={() => !removing && setRemove(null)}
        title="Delete this entry?"
        description={`${remove ? `${remove.title}, ${remove.detail}. ` : ""}It is deleted from Halo.`}
        actions={[
          <DialogAction key="keep" label="Keep" onPress={() => setRemove(null)} disabled={removing} />,
          <DialogAction key="delete" label={removing ? "Deleting…" : "Delete"} variant="outline" danger onPress={() => void confirmRemove()} disabled={removing} />,
        ]}
      />
    </>
  );
}

/** The Log's loading shape: three rows of two tiles. */
export function LogSkeleton() {
  return (
    <View style={{ gap: TILE_GAP }}>
      {Array.from({ length: 3 }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", gap: TILE_GAP }}>
          <Skeleton radius={18} style={{ flex: 1, height: TILE_HEIGHT }} />
          <Skeleton radius={18} style={{ flex: 1, height: TILE_HEIGHT }} />
        </View>
      ))}
    </View>
  );
}

/** A journal list dose as the dose editor takes it: the list's title is the medicine, its detail the dose ("Taken" for none). */
function entryDose(e: LoggedEntry): Dose {
  return { id: e.id, ts: e.ts, name: e.title, dose: e.detail === "Taken" ? "" : e.detail, tag: medicineTag(e.title), fromFitbit: e.source === "health_connect" };
}
