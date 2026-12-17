// A small pure string hash for the pipeline's memo keys (the web app used sha1 from node:crypto, which Hermes
// lacks). Two FNV-1a 32-bit passes over the input, seeded differently, give a 16-hex-character key, the same
// width as the web's truncated sha1. Only equality matters: a key changes when its inputs do.

function fnv1a(s: string, seed: number) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 16 hex characters derived from `s`. */
export const sha = (s: string) =>
  fnv1a(s, 0x811c9dc5).toString(16).padStart(8, "0") + fnv1a(s, 0x9747b28c).toString(16).padStart(8, "0");

/**
 * The same two FNV-1a passes, fed in pieces: what an import wrote, hashed as it writes, with no one big string built.
 * Equal digests mean equal input, as `sha` (the pieces are separated, so "ab"+"c" and "a"+"bc" differ).
 */
export class Fingerprint {
  private a = 0x811c9dc5;
  private b = 0x9747b28c;
  private feed(s: string) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      this.a = Math.imul(this.a ^ c, 0x01000193);
      this.b = Math.imul(this.b ^ c, 0x01000193);
    }
  }
  add(s: string): this {
    this.feed(s);
    this.feed("\u0000");
    return this;
  }
  /** Samples as "ts:v" pairs, without a JSON string for the whole day. */
  samples<T extends { ts: number }>(xs: T[], value: (x: T) => number): this {
    for (const x of xs) this.feed(`${x.ts}:${value(x)},`);
    return this.add("");
  }
  digest(): string {
    return (this.a >>> 0).toString(16).padStart(8, "0") + (this.b >>> 0).toString(16).padStart(8, "0");
  }
}
