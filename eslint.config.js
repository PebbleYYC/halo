// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    // The package root (and its icons index) loads every Lucide icon. Icons come from src/ui/icons.ts.
    ignores: ["src/ui/icons.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [
          { name: "lucide-react-native", allowTypeImports: true, message: "Import icons from @/ui/icons." },
          { name: "lucide-react-native/icons", message: "Import icons from @/ui/icons." },
        ],
      }],
    },
  },
]);
