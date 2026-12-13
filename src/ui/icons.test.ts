import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Each icon in src/ui/icons.ts names the module it comes from by hand; check every name against lucide's own index.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const lucide = new Map<string, string>();
for (const m of read("../../node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs").matchAll(/export \{([^}]*)\} from '\.\/icons\/([a-z0-9-]+)\.mjs'/g))
  for (const part of m[1].split(",")) lucide.set(part.trim().replace(/^default as /, ""), m[2]);
const ours = [...read("./icons.ts").matchAll(/export \{ default as (\w+) \} from "lucide-react-native\/icons\/([a-z0-9-]+)"/g)];

describe("icons", () => {
  it("imports each icon from its own lucide module", () => {
    expect(ours.length).toBeGreaterThan(100);
    for (const [, name, file] of ours) expect([name, file]).toEqual([name, lucide.get(name)]);
  });
});
