// Body map `/health/body?d=`: your body in 3D, with its systems (skin, muscles, bones and joints, nerves) to switch
// between. Tap where it hurts and it's kept on this phone; the Journal's headaches, back pain and other symptoms show
// on their own; last night's vitals sit on the heart, lungs and brain. The figure is a page (assets/bodymap/body.html,
// three.js) in a WebView, fed from getBodyMap; it runs offline from the APK's own assets, where
// plugins/withBodyMapAssets.js puts the page, three.js, the anatomy and Inter.
import * as React from "react";
import { View } from "react-native";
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

/** Where the page and its files are in the APK (plugins/withBodyMapAssets.js). */
const PAGE = "file:///android_asset/bodymap/body.html";

export default function BodyMapScreen() {
  const c = useCalm();
  const onBack = useBack("/health/monitor");
  const { d } = useDay();
  const bottom = useBottomClearance("detail");
  const [failed, setFailed] = React.useState(false);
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
    let m: { type?: string; what?: string; state?: BodyMapState };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "ready") setReady(true);
    else if (m.type === "state" && m.state) void saveBodyMap(m.state);
    // Only the figure not loading closes the map; a photo it couldn't read is the page's own to say.
    else if (m.type === "error" && (m.what === "three" || m.what === "anatomy")) setFailed(true);
  }, []);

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
