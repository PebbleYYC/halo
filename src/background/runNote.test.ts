import { describe, expect, it } from "vitest";
import { runCodeWords, runNoteWords } from "./runNote";

describe("runNoteWords", () => {
  it("turns known codes into words", () => {
    expect(runCodeWords("no_paired_device")).toBe("No paired device");
    expect(runCodeWords("permission_missing:HeartRate")).toBe(
      "Heart rate not allowed",
    );
    expect(runCodeWords("permission_missing:Steps")).toBe("Steps not allowed");
    expect(runCodeWords("type_failed:heart-rate")).toBe(
      "Couldn't read heart rate",
    );
    expect(runCodeWords("spo2_failed")).toBe("Couldn't read blood oxygen");
  });

  it("joins several codes", () => {
    expect(
      runNoteWords("permission_missing:HeartRate; permission_missing:Steps"),
    ).toBe("Heart rate not allowed · Steps not allowed");
  });

  it("shows unknown text as is", () => {
    expect(runNoteWords("no background access")).toBe("no background access");
    expect(runNoteWords("Network request failed")).toBe(
      "Network request failed",
    );
    expect(runCodeWords("other:thing")).toBe("other:thing");
  });
});
