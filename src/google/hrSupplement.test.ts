import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
  },
}));

const { MemoryStore } = await import("@/data/memory");
const { syncGoogleHeartRate } = await import("./hrSupplement");

const TZ = "UTC";
const NOW = Date.parse("2026-12-02T22:00:00Z");
const sec = (iso: string) => Date.parse(iso) / 1000;
const hr = (iso: string, bpm: number) => ({ heartRate: { sampleTime: { physicalTime: iso }, beatsPerMinute: bpm } });

let store: InstanceType<typeof MemoryStore>;
beforeEach(() => {
  storage.clear();
  store = new MemoryStore();
});

const opts = (points: unknown[]) => ({
  timeZone: TZ,
  token: async () => "at",
  fetch: vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const f = url.searchParams.get("filter") ?? "";
    // Only today's window holds the game.
    return new Response(JSON.stringify({ dataPoints: f.includes(`>= "2026-12-02`) ? points : [] }));
  }) as unknown as typeof fetch,
  now: () => NOW,
  sleep: async () => {},
  log: { warn: vi.fn() },
});

describe("syncGoogleHeartRate", () => {
  it("replaces Health Connect's heart rate where Google has samples, and keeps it after Google's newest", async () => {
    await store.putHr([
      { ts: sec("2026-12-02T18:30:00Z"), bpm: 92 },
      { ts: sec("2026-12-02T18:30:30Z"), bpm: 90 },
      { ts: sec("2026-12-02T21:00:00Z"), bpm: 70 },
    ]);
    const r = await syncGoogleHeartRate(store, opts([hr("2026-12-02T18:30:10Z", 165), hr("2026-12-02T18:52:00Z", 190)]));
    expect(r).toEqual({ written: 2, warnings: [] });
    const all = await store.readHr(sec("2026-12-02T00:00:00Z"), sec("2026-12-03T00:00:00Z"));
    expect(all.map((s) => s.bpm)).toEqual([165, 190, 70]);
  });

  it("leaves Health Connect's alone when Google has nothing", async () => {
    await store.putHr([{ ts: sec("2026-12-02T18:30:00Z"), bpm: 92 }]);
    const r = await syncGoogleHeartRate(store, opts([]));
    expect(r.written).toBe(0);
    expect((await store.readHr(0, sec("2026-12-03T00:00:00Z"))).map((s) => s.bpm)).toEqual([92]);
  });
});
