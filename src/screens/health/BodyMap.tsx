// Body map `/health/body?d=`: your body in 3D, with its systems (skin, muscles, bones and joints, nerves) to switch
// between. Tap where it hurts and it's logged in the Journal (a symptoms entry with its spot, listed there like the
// rest); the Journal's headaches, back pain and other symptoms show on their own; last night's vitals sit on the heart, lungs and brain. The figure is a page (assets/bodymap/body.html,
// three.js) in a WebView, fed from getBodyMap; it runs offline from the APK's own assets, where
// plugins/withBodyMapAssets.js puts the page, three.js, the anatomy and Inter.
import * as React from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useDay } from "@/lib/day";
import { getBodyMap, type PainMark } from "@/queries/bodyMap";
import { newId, type BodyPain, type Severity } from "@/queries/log";
import { localDay } from "@/lib/time";
import { File } from "expo-file-system";
import { currentModel, dropAllModels, dropModel, keepModel, MODEL_PROBLEM, trialModel } from "@/state/ownModel";
import { useApp, useQuery, useQueryCtx } from "@/state/app";
import { loadBodyMap, saveBodyMap, type BodyMapMark, type BodyMapState } from "@/state/bodyMap";
import { bumpJournal, useJournalVersion } from "@/screens/journal/state";
import { Txt } from "@/ui";
import { useCalm } from "@/ui/calm";
import { DetailHeader } from "@/ui/components/DetailHeader";
import { useBottomClearance } from "@/ui/components/PageShell";
import { reduceMotionNow } from "@/ui/motion/system";
import { useBack } from "@/screens/detail/nav";
import { BODY_MAP_INFO } from "./info";

/** Where the page and its files are in the APK (plugins/withBodyMapAssets.js). */
const PAGE = "file:///android_asset/bodymap/body.html";
const SEVERITY: Record<1 | 2 | 3, Severity> = { 1: "MILD", 2: "MODERATE", 3: "SEVERE" };

/** A mark as its Journal entry's data: an empty symptoms list, how bad, and the spot. */
function entryData(m: BodyMapMark): { symptoms: []; pain: Severity; body: BodyPain } {
  return {
    symptoms: [], pain: SEVERITY[m.sev],
    body: { mark: m.id, region: m.region, p: m.p, ...(m.head && { head: true as const }), ...(m.where !== undefined && { where: m.where }), ...(m.layer && { layer: m.layer }), ...(typeof m.note === "string" && m.note.trim() && { note: m.note.trim().slice(0, 160) }) },
  };
}
/** What of a mark its entry holds, to tell when it changed. */
const shape = (m: BodyMapMark) => JSON.stringify(entryData(m));

export default function BodyMapScreen() {
  const c = useCalm();
  const onBack = useBack("/health/monitor");
  const { d } = useDay();
  const bottom = useBottomClearance("detail");
  const [failed, setFailed] = React.useState(false);
  const journal = useJournalVersion();
  const { data } = useQuery((ctx) => getBodyMap(d, ctx), [d, journal], `bodymap:${d}:${journal}`);
  const ctx = useQueryCtx();
  const app = useApp();
  // The marks now in the Journal, by the page's id: what the page sends back is compared with these.
  const saved = React.useRef(new Map<string, { entry: string; ts: number; shape: string }>());
  const web = React.useRef<WebView>(null);
  const [ready, setReady] = React.useState(false);
  const [marks, setMarks] = React.useState<BodyMapState | null>(null);
  const handed = React.useRef(false);
  // Your own 3D model (state/ownModel): the one in use, and one being tried. The page is told to show a model, and
  // says when it has (or couldn't); a tried one is kept only then, and the one before it goes back on if not.
  const model = React.useRef<File | null>(currentModel());
  const trial = React.useRef<File | null>(null);
  const showModel = React.useCallback((uri: string | null, note?: string) => {
    web.current?.injectJavaScript(`window.haloHead && window.haloHead(${JSON.stringify(uri)}, ${JSON.stringify(note ?? null)});true;`);
  }, []);
  const pickModel = React.useCallback(async (pick: boolean) => {
    try {
      if (!pick) {
        dropAllModels();
        model.current = null;
        showModel(null);
        return;
      }
      const r = await File.pickFileAsync({ mimeTypes: ["model/gltf-binary", "application/octet-stream", "*/*"] });
      if (r.canceled || !r.result) return;
      const t = await trialModel(r.result);
      if (typeof t === "string") {
        showModel(model.current?.uri ?? null, MODEL_PROBLEM[t]);
        return;
      }
      if (trial.current) dropModel(trial.current);
      trial.current = t;
      showModel(t.uri);
    } catch (e) {
      console.warn(`[bodymap] model failed: ${e instanceof Error ? e.name : "error"}`);
    }
  }, [showModel]);
  const modelShown = React.useCallback((uri: string | null, ok: boolean) => {
    const t = trial.current;
    if (!t || t.uri !== uri) return;
    trial.current = null;
    if (ok) {
      keepModel(t);
      model.current = t;
    } else {
      dropModel(t);
      showModel(model.current?.uri ?? null, "That model couldn't be opened. Your current one is unchanged.");
    }
  }, [showModel]);
  React.useEffect(() => {
    if (ready) showModel(model.current?.uri ?? null);
  }, [ready, showModel]);
  const queue = React.useRef<Promise<void>>(Promise.resolve());

  // The page's own choices stay on this phone (Journal symptoms hidden from the figure, where a headache sat); marks
  // tapped before they were logged in the Journal are logged now, once, at the time they were tapped.
  React.useEffect(() => {
    if (!ctx || marks) return;
    void loadBodyMap().then(async (s) => {
      if (s.mine.length) {
        const rows = s.mine.map((m) => {
          const ts = /^\d{13}$/.test(m.id) ? Math.floor(Number(m.id) / 1000) : ctx.now;
          return { id: newId(), type: "symptoms", ts, day: localDay(ts, ctx.timeZone), data: entryData(m), createdAt: ctx.now, source: "pulse" as const };
        });
        await ctx.store.addLoggedEntries(rows).catch(() => {});
        await saveBodyMap({ ...s, mine: [] });
        bumpJournal();
      }
      setMarks({ ...s, mine: [] });
    });
  }, [ctx, marks]);

  React.useEffect(() => {
    if (!data) return;
    saved.current = new Map(data.mine.map((m: PainMark) => [m.id, { entry: m.entry, ts: m.ts, shape: shape(m as BodyMapMark) }]));
  }, [data]);

  // The page's marks as it sends them: new ones logged, removed ones deleted, changed ones saved again in place.
  const sync = React.useCallback(async (mine: BodyMapMark[]) => {
    if (!ctx) return;
    const now = Math.floor(Date.now() / 1000);
    const next = new Map(mine.map((m) => [m.id, m]));
    let changed = false;
    for (const [id, s] of saved.current) {
      if (next.has(id)) continue;
      await ctx.store.deleteLoggedEntry(s.entry).catch(() => null);
      saved.current.delete(id);
      changed = true;
    }
    for (const m of mine) {
      const was = saved.current.get(m.id), sh = shape(m);
      if (was && was.shape === sh) continue;
      if (was) await ctx.store.deleteLoggedEntry(was.entry).catch(() => null);
      const ts = was?.ts ?? now, entry = was?.entry ?? newId();
      await ctx.store.addLoggedEntries([{ id: entry, type: "symptoms", ts, day: localDay(ts, ctx.timeZone), data: entryData(m), createdAt: now, source: "pulse" }]).catch(() => {});
      saved.current.set(m.id, { entry, ts, shape: sh });
      changed = true;
    }
    if (changed) {
      bumpJournal();
      app.dataChanged();
    }
  }, [ctx, app]);

  // Once the page is up and both the data and the saved marks are in, hand them over; again whenever the data changes.
  React.useEffect(() => {
    if (!ready || !data || !marks) return;
    // The marks go over with the first data only: after that the page owns them, and what it logs comes back as data.
    const first = !handed.current;
    handed.current = true;
    web.current?.injectJavaScript(`window.haloBody && window.haloBody(${JSON.stringify(first ? { ...data, state: { ...marks, mine: data.mine } } : data)});true;`);
    // The marks go over once; after that the page owns them and sends them back as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, marks === null]);

  const onMessage = React.useCallback((e: WebViewMessageEvent) => {
    let m: { type?: string; what?: string; state?: BodyMapState; pick?: boolean; uri?: string; ok?: boolean };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "ready") setReady(true);
    else if (m.type === "head" && m.pick !== undefined) void pickModel(m.pick);
    else if (m.type === "head") modelShown(m.uri ?? null, !!m.ok);
    else if (m.type === "state" && m.state) {
      void saveBodyMap({ ...m.state, mine: [] });
      const mine = m.state.mine ?? [];
      queue.current = queue.current.then(() => sync(mine)).catch(() => {});   // one at a time, in the order sent
    }
    // Only the figure not loading closes the map; a photo it couldn't read is the page's own to say.
    else if (m.type === "error" && (m.what === "three" || m.what === "anatomy")) setFailed(true);
  }, [sync, pickModel, modelShown]);

  // What the page needs before it starts: the theme's colours, the room to leave at the bottom, and whether to hold still.
  const boot = React.useMemo(() => {
    const halo = {
      theme: { ground: c.ground, card: c.card, ink: c.ink, sub: c.sub, line: c.line, blue: c.system.blue },
      reduceMotion: reduceMotionNow(),
      bottom,
    };
    return `window.HALO=${JSON.stringify(halo)};true;`;
  }, [c, bottom]);

  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <DetailHeader title="Body map" onBack={onBack} info={BODY_MAP_INFO} />
      {failed ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Txt size={15} lineHeight={20} align="center" style={{ color: c.sub }}>
            The body map couldn’t open on this phone.
          </Txt>
        </View>
      ) : (
        <WebView
          ref={web}
          source={{ uri: PAGE }}
          originWhitelist={["file://*"]}
          injectedJavaScriptBeforeContentLoaded={boot}
          onMessage={onMessage}
          // The page reads its own files (three.js, the anatomy, the fonts) from the APK's assets, and nothing else.
          allowFileAccess
          allowFileAccessFromFileURLs
          javaScriptEnabled
          domStorageEnabled={false}
          setSupportMultipleWindows={false}
          overScrollMode="never"
          style={{ flex: 1, backgroundColor: c.ground }}
          containerStyle={{ backgroundColor: c.ground }}
          onShouldStartLoadWithRequest={(r) => r.url.startsWith("file://")}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
          // Settings again once loaded, in case the page started before they were injected.
          onLoadEnd={() => web.current?.injectJavaScript(`if(!window.HALO){${boot}}true;`)}
        />
      )}
    </View>
  );
}
