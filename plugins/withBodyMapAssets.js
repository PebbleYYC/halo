// Puts the Body map's page and files in the APK's assets (android/app/src/main/assets/bodymap), where its WebView
// opens them as file:///android_asset/bodymap/… : the page, three.js, the anatomy, the figures' textures (skin, hair,
// eyebrows, eyelashes), TensorFlow.js with MoveNet, BlazePose and FaceMesh (to read a photo on the phone, for the likeness) three.js's glTF loader (to show a ready-made 3D model), and
// Inter for its text. Opening them straight from the APK needs nothing unpacked first. Survives `expo prebuild --clean`.
const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("@expo/config-plugins");

const FILES = [
  ["assets/bodymap/body.html", "body.html"],
  ["assets/bodymap/three.bmjs", "three.js"],
  ["assets/bodymap/anatomy.bmd", "anatomy.json"],
  ["assets/bodymap/tf.bmjs", "tf.js"],
  ["assets/bodymap/movenet.bmj", "movenet.json"],
  ["assets/bodymap/movenet.bmw", "movenet.bin"],
  ["assets/bodymap/blazepose.bmj", "blazepose.json"],
  ["assets/bodymap/blazepose.bmw", "blazepose.bin"],
  ["assets/bodymap/facemesh.bmj", "facemesh.json"],
  ["assets/bodymap/facemesh.bmw", "facemesh.bin"],
  ["assets/bodymap/gltf.bmjs", "gltf.js"],
  ["assets/bodymap/skin-male.jpg", "skin-male.jpg"],
  ["assets/bodymap/skin-female.jpg", "skin-female.jpg"],
  ["assets/bodymap/hair-male.png", "hair-male.png"],
  ["assets/bodymap/hair-female.png", "hair-female.png"],
  ["assets/bodymap/brows-male.png", "brows-male.png"],
  ["assets/bodymap/brows-female.png", "brows-female.png"],
  ["assets/bodymap/lashes-male.png", "lashes-male.png"],
  ["assets/bodymap/lashes-female.png", "lashes-female.png"],
  ["node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf", "inter-400.ttf"],
  ["node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf", "inter-600.ttf"],
  ["node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf", "inter-700.ttf"],
];

module.exports = function withBodyMapAssets(config) {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const dest = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "assets", "bodymap");
      fs.mkdirSync(dest, { recursive: true });
      for (const [from, to] of FILES) fs.copyFileSync(path.join(cfg.modRequest.projectRoot, from), path.join(dest, to));
      return cfg;
    },
  ]);
};
