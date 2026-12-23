import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("./net", () => ({ deviceFetch: fetch }));
vi.mock("./providers", () => ({ modelFor: () => null }));
vi.mock("./storage", () => ({ apiKey: async () => null, coachSetup: async () => null }));

const { whyFailed } = await import("./discover");

function apiError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { name: "AI_APICallError", statusCode });
}

describe("whyFailed", () => {
  it("says a 400 or 404 in plain words, never the raw error", () => {
    expect(whyFailed(apiError(400, "Bad Request: tools[0] invalid"))).toBe("the provider turned the request down");
    expect(whyFailed(apiError(404, "Not Found"))).toBe("the provider turned the request down");
  });

  it("says an unknown error in plain words", () => {
    const e = Object.assign(new Error("tool call 'x' had bad arguments"), { name: "AI_InvalidToolArgumentsError" });
    expect(whyFailed(e)).toBe("something went wrong");
    expect(whyFailed("nope")).toBe("something went wrong");
  });

  it("keeps the kinds it already knew", () => {
    expect(whyFailed(apiError(401, "Unauthorized"))).toBe("the key was refused");
    expect(whyFailed(apiError(429, "Too Many"))).toBe("the provider’s rate limit");
    expect(whyFailed(apiError(503, "Unavailable"))).toBe("the provider had an error");
    expect(whyFailed(new Error("no answer"))).toBe("no answer");
  });
});
