import { describe, expect, it } from "vitest";
import { locationRegained, locationRowAction } from "./locationRow";

describe("locationRowAction", () => {
  it("opens Android settings once Android stops asking", () => {
    expect(locationRowAction("denied")).toBe("open-settings");
  });
  it("asks while Android can still ask", () => {
    expect(locationRowAction("undetermined")).toBe("ask");
    expect(locationRowAction(null)).toBe("ask");
  });
});

describe("locationRegained", () => {
  it("is true when location turns on after being off", () => {
    expect(locationRegained("denied", "granted")).toBe(true);
    expect(locationRegained("undetermined", "granted")).toBe(true);
  });
  it("is false on the first read or when nothing changed", () => {
    expect(locationRegained(null, "granted")).toBe(false);
    expect(locationRegained("granted", "granted")).toBe(false);
    expect(locationRegained("denied", "denied")).toBe(false);
  });
});
