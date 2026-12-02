import { describe, expect, it } from "vitest";
import { emptyMetrics } from "@/data/types";
import { formatReport, hrLine, summarize, type RawRecord } from "./dataCheckSummary";

const TZ = "Asia/Kolkata";
const at = (day: string, t: string) => `${day}T${t}+05:30`;
const fitbit = (type?: number) => ({ dataOrigin: "com.fitbit.FitbitMobile", device: type == null ? null : { type } });

describe("data check summary", () => {
  it("splits a day's steps by app and device and shows what Halo stored", () => {
    const steps: RawRecord[] = [
      { metadata: fitbit(1), startTime: at("2026-10-06", "08:00:00"), endTime: at("2026-10-06", "09:00:00"), count: 4000 },
      { metadata: fitbit(1), startTime: at("2026-10-06", "18:00:00"), endTime: at("2026-10-06", "19:00:00"), count: 2000 },
      { metadata: fitbit(2), startTime: at("2026-10-06", "08:00:00"), endTime: at("2026-10-06", "09:00:00"), count: 4500 },
    ];
    const spo2: RawRecord[] = [{ metadata: fitbit(1), time: at("2026-10-06", "06:30:00"), percentage: 96 }];
    const m = { ...emptyMetrics("2026-10-06"), steps: 6000, spo2Pct: 96 };
    const [day] = summarize({ Steps: steps, OxygenSaturation: spo2 }, [], [m], [], ["2026-10-06"], TZ);
    const st = day.metrics.find((x) => x.key === "steps")!;
    expect(st.pulse).toBe(6000);
    expect(st.sources.map((s) => [s.source, s.value, s.fitbit])).toEqual([
      ["Fitbit app/watch", 6000, true],
      ["Fitbit app/phone", 4500, false],
    ]);
    const sp = day.metrics.find((x) => x.key === "spo2")!;
    expect(sp.sources[0].detail).toBe("06:30 96");
    const text = formatReport([day], "fitbit_only");
    expect(text).toContain("Steps: Halo 6000");
    expect(text).toContain("★ Fitbit app/watch: 6000");
  });
});

describe("hrLine", () => {
  it("gives each source's peak and when, against Halo's stored peak", () => {
    const rec = (origin: string, samples: [string, number][]) => ({ metadata: { dataOrigin: origin, device: { type: 2 } }, samples: samples.map(([time, beatsPerMinute]) => ({ time, beatsPerMinute })) });
    const l = hrLine("2026-12-02", [rec("com.fitbit.FitbitMobile", [["2026-12-02T18:30:00Z", 150], ["2026-12-02T18:52:00Z", 190]])], [{ ts: Date.parse("2026-12-02T19:21:00Z") / 1000, bpm: 154 }], "UTC");
    expect(l.pulse).toBe(154);
    expect(l.sources[0]).toMatchObject({ value: 190, records: 2, detail: "peak at 18:52, mean 170" });
  });
});
