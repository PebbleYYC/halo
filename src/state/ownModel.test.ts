import { describe, expect, it, vi } from "vitest";
import { checkGlb, fromBase64, MODEL_MAX } from "./ownModel";

vi.mock("expo-file-system", () => ({ File: class {}, Paths: { document: { list: () => [] } } }));
vi.mock("expo-file-system/legacy", () => ({ readAsStringAsync: vi.fn(), getInfoAsync: vi.fn() }));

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

describe("fromBase64", () => {
  it("reads a .glb's first 12 bytes as base64 gives them", () => {
    // "glTF", version 2, length 4096, as the phone reads them
    const b = fromBase64(Buffer.from(header(GLTF, 2, 4096)).toString("base64"));
    expect(checkGlb(b, 4096)).toBe("ok");
    expect(Array.from(fromBase64("Z2xURg=="))).toEqual([0x67, 0x6c, 0x54, 0x46]);
  });
});
