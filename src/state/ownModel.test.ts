import { describe, expect, it, vi } from "vitest";
import { File } from "expo-file-system";
import { checkGlb, MODEL_MAX, trialModel } from "./ownModel";

const copied = vi.hoisted(() => ({ size: 0 }));
vi.mock("expo-file-system", () => ({
  File: class {
    exists = true; deleted = false;
    get size() { return copied.size; }
    delete() { this.deleted = true; }
  },
  Paths: { document: { list: () => [] } },
}));
vi.mock("expo-file-system/legacy", () => ({ copyAsync: vi.fn(async () => {}) }));

const header = (magic: number, version: number, length: number) => {
  const b = new Uint8Array(12), v = new DataView(b.buffer);
  v.setUint32(0, magic, true); v.setUint32(4, version, true); v.setUint32(8, length, true);
  return b;
};
const GLTF = 0x46546c67;

describe("checkGlb", () => {
  it("takes a glTF binary, version 2, as long as it says", () => {
    expect(checkGlb(header(GLTF, 2, 1000), 1000)).toBe("ok");
  });
  it("turns away anything else: a photo, a text file, glTF 1, or too few bytes", () => {
    expect(checkGlb(header(0xe0ffd8ff, 2, 1000), 1000)).toBe("not-glb");
    expect(checkGlb(new TextEncoder().encode("{\"asset\":{}}"), 12)).toBe("not-glb");
    expect(checkGlb(header(GLTF, 1, 1000), 1000)).toBe("not-glb");
    expect(checkGlb(new Uint8Array(4), 4)).toBe("not-glb");
  });
  it("turns away one cut short, or too large", () => {
    expect(checkGlb(header(GLTF, 2, 5000), 1000)).toBe("cut-short");
    expect(checkGlb(header(GLTF, 2, 1000), MODEL_MAX + 1)).toBe("too-big");
  });
});

describe("trialModel", () => {
  const picked = (size: number) => { copied.size = size; return new (File as unknown as new () => File)(); };
  it("copies a pick in as a trial for the page to open", async () => {
    expect(await trialModel(picked(38_000_000))).toBeInstanceOf(File);
  });
  it("turns away one that's too large", async () => {
    expect(await trialModel(picked(MODEL_MAX + 1))).toBe("too-big");
  });
});
