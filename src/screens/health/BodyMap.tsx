// Body map `/health/body?d=`: your body in 3D, with its systems (skin, muscles, bones and joints, nerves) to switch
// between. Tap where it hurts and it's kept on this phone; the Journal's headaches, back pain and other symptoms show
// on their own; last night's vitals sit on the heart, lungs and brain. The figure is a page (assets/bodymap/body.html,
// three.js) in a WebView, fed from getBodyMap; it runs offline from files bundled with the app.
import * as React from "react";
import { View } from "react-native";
import { Asset } from "expo-asset";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useDay } from "@/lib/day";
import { getBodyMap } from "@/queries/bodyMap";
import { useQuery } from "@/state/app";
import { loadBodyMap, saveBodyMap, type BodyMapState } from "@/state/bodyMap";
import { Txt } from "@/ui";
import { useCalm } from "@/ui/calm";
import { DetailHeader } from "@/ui/components/DetailHeader";
import { useBottomClearance } from "@/ui/components/PageShell";
import { reduceMotionNow } from "@/ui/motion/system";
import { useBack } from "@/screens/detail/nav";
import { BODY_MAP_INFO } from "./info";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles these files as assets (metro.config.js). */
const FILES = {
  page: require("../../../assets/bodymap/body.html"),
  three: require("../../../assets/bodymap/three.bmjs"),
  anatomy: require("../../../assets/bodymap/anatomy.bmd"),
  inter400: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
  inter600: require("@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf"),
  inter700: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

type Files = Record<keyof typeof FILES, string>;

/** The bundled files on disk (expo-asset copies them out of the app on first use). */
function useFiles(): Files | "failed" | null {
  const [files, setFiles] = React.useState<Files | "failed" | null>(null);
  React.useEffect(() => {
    let live = true;
    const keys = Object.keys(FILES) as (keyof typeof FILES)[];
    Asset.loadAsync(keys.map((k) => FILES[k]))
      .then((assets) => {
        const uris = assets.map((a) => a.localUri ?? a.uri);
        if (live) setFiles(Object.fromEntries(keys.map((k, i) => [k, uris[i]])) as Files);
      })
      .catch(() => live && setFiles("failed"));
    return () => {
      live = false;
    };
  }, []);
  return files;
}

export default function BodyMapScreen() {
  const c = useCalm();
  const onBack = useBack("/health/monitor");
  const { d } = useDay();
  const bottom = useBottomClearance("detail");
  const files = useFiles();
  const { data } = useQuery((ctx) => getBodyMap(d, ctx), [d], `bodymap:${d}`);
  const web = React.useRef<WebView>(null);
  const [ready, setReady] = React.useState(false);
  const [marks, setMarks] = React.useState<BodyMapState | null>(null);

  React.useEffect(() => {
    void loadBodyMap().then(setMarks);
  }, []);

  // Once the page is up and both the data and the saved marks are in, hand them over; again whenever the data changes.
  React.useEffect(() => {
    if (!ready || !data || !marks) return;
    web.current?.injectJavaScript(`window.haloBody && window.haloBody(${JSON.stringify({ ...data, state: marks })});true;`);
    // The marks go over once; after that the page owns them and sends them back as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, marks === null]);

  const onMessage = React.useCallback((e: WebViewMessageEvent) => {
    let m: { type?: string; state?: BodyMapState };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "ready") setReady(true);
    else if (m.type === "state" && m.state) void saveBodyMap(m.state);
  }, []);

  // What the page needs before it starts: where its files are, the theme's colours, and whether to hold still.
  const boot = React.useMemo(() => {
    if (!files || files === "failed") return "";
    const halo = {
      three: files.three,
      anatomy: files.anatomy,
      fonts: { 400: files.inter400, 600: files.inter600, 700: files.inter700 },
      theme: { ground: c.ground, card: c.card, ink: c.ink, sub: c.sub, line: c.line, blue: c.system.blue },
      reduceMotion: reduceMotionNow(),
      bottom,
    };
    return `window.HALO=${JSON.stringify(halo)};true;`;
  }, [files, c, bottom]);

  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <DetailHeader title="Body map" onBack={onBack} info={BODY_MAP_INFO} />
      {files === "failed" ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Txt size={15} lineHeight={20} align="center" style={{ color: c.sub }}>
            The body map couldn’t open. Close Halo and open it again.
          </Txt>
        </View>
      ) : files ? (
        <WebView
          ref={web}
          source={{ uri: files.page }}
          originWhitelist={["file://*"]}
          injectedJavaScriptBeforeContentLoaded={boot}
          onMessage={onMessage}
          // The page reads its own files (three.js, the anatomy, the fonts) from the app's cache, and nothing else.
          allowFileAccess
          allowFileAccessFromFileURLs
          javaScriptEnabled
          domStorageEnabled={false}
          setSupportMultipleWindows={false}
          overScrollMode="never"
          style={{ flex: 1, backgroundColor: c.ground }}
          containerStyle={{ backgroundColor: c.ground }}
          onShouldStartLoadWithRequest={(r) => r.url.startsWith("file://")}
        />
      ) : null}
    </View>
  );
}
