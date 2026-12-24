import { describe, expect, it } from "vitest";
import { syncFailure, syncFailureLine, syncShellStatus } from "./syncShell";

const NOW = 1_800_000_000_000;
const app = (over: { lastSyncTs?: number | null; lastError?: string | null; error?: string | null; status?: string; source?: string | null } = {}) => ({
  source: over.source === undefined ? "health_connect" : over.source,
  status: over.status ?? "ready",
  error: over.error ?? null,
  sync: { lastSyncTs: over.lastSyncTs === undefined ? NOW / 1000 - 600 : over.lastSyncTs, lastError: over.lastError ?? null },
});

describe("band sync status", () => {
  it("is ok within two hours", () => {
    expect(syncShellStatus(app(), NOW).status.sync.state).toBe("ok");
  });
  it("is stale after two hours without a sync", () => {
    expect(syncShellStatus(app({ lastSyncTs: NOW / 1000 - 3 * 3600 }), NOW).status.sync.state).toBe("stale");
  });
  it("is an error when the last run failed, even without a live error", () => {
    expect(syncShellStatus(app({ lastError: "Health Connect timed out" }), NOW).status.sync.state).toBe("error");
    expect(syncShellStatus(app({ error: "Failed" }), NOW).status.sync.state).toBe("error");
  });
  it("shows syncing over everything else", () => {
    expect(syncShellStatus(app({ status: "syncing", lastError: "x" }), NOW).status.sync.state).toBe("syncing");
  });
  it("never goes stale on demo data", () => {
    expect(syncShellStatus(app({ source: "demo", lastSyncTs: null }), NOW).status.sync.state).toBe("ok");
  });
});

describe("sync failure reason", () => {
  it("gives a background run's stored error when there is no live one", () => {
    expect(syncFailure(app({ lastError: "Health Connect timed out" }))).toBe("Health Connect timed out");
  });
  it("prefers the live error", () => {
    expect(syncFailure(app({ error: "Failed", lastError: "older" }))).toBe("Failed");
  });
  it("is null when nothing failed", () => {
    expect(syncFailure(app())).toBeNull();
  });
});

describe("sync sheet failure line", () => {
  it("reads a Google failure in words", () => {
    expect(syncFailureLine(app({ source: "google", lastError: "[google] days: http_503 (HTTP 503)" }))).toBe("Google is having trouble, retrying");
  });
  it("keeps Health Connect text as is", () => {
    expect(syncFailureLine(app({ lastError: "Health Connect timed out" }))).toBe("Health Connect timed out");
  });
  it("is hidden while a sync runs", () => {
    expect(syncFailureLine(app({ source: "google", status: "syncing", lastError: "[google] days: http_503 (HTTP 503)" }))).toBeNull();
  });
});
