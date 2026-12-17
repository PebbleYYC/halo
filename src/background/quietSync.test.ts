import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {}, multiRemove: async () => {} } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("@/health/sync", () => ({ IMPORT_VERSION: 4 }));

const { stampKey, unchanged } = await import("./quietSync");
const { Fingerprint, sha } = await import("@/pipeline/hash");

const key = stampKey({ fingerprint: "f", userData: "u", today: "2026-12-16" });

describe("unchanged", () => {
  it("skips only with the same import, user data, day and app version, and no new marked day", () => {
    expect(unchanged({ key, leftDirty: [] }, key, [])).toBe(true);
    // Days a skipped run already left marked hold the same data.
    expect(unchanged({ key, leftDirty: ["2026-12-16"] }, key, ["2026-12-16"])).toBe(true);
  });
  it("rescores when anything differs", () => {
    expect(unchanged(null, key, [])).toBe(false);
    expect(unchanged({ key, leftDirty: [] }, stampKey({ fingerprint: "g", userData: "u", today: "2026-12-16" }), [])).toBe(false);
    expect(unchanged({ key, leftDirty: [] }, stampKey({ fingerprint: "f", userData: "v", today: "2026-12-16" }), [])).toBe(false);
    expect(unchanged({ key, leftDirty: [] }, stampKey({ fingerprint: "f", userData: "u", today: "2026-12-17" }), [])).toBe(false);
    expect(unchanged({ key, leftDirty: [] }, stampKey({ fingerprint: "f", userData: "u", today: "2026-12-16", appVersion: "1.0.1" }), [])).toBe(false);
    // A day marked by an edit or the live heart rate since.
    expect(unchanged({ key, leftDirty: [] }, key, ["2026-12-16"])).toBe(false);
  });
});

describe("Fingerprint", () => {
  it("matches for the same pieces and keeps them apart", () => {
    const f = () => new Fingerprint().add("ab").samples([{ ts: 1, bpm: 60 }], (x) => x.bpm).digest();
    expect(f()).toBe(f());
    expect(new Fingerprint().add("ab").add("c").digest()).not.toBe(new Fingerprint().add("a").add("bc").digest());
    expect(new Fingerprint().samples([{ ts: 1, v: 2 }], (x) => x.v).digest()).not.toBe(new Fingerprint().samples([{ ts: 1, v: 3 }], (x) => x.v).digest());
    expect(f()).not.toBe(sha("ab"));
  });
});
