import { describe, expect, it, vi } from "vitest";
import type { HindsightClient } from "../src/client";
import {
  bindIndexOnLoad,
  connectionKey,
  type ConnectionSettings,
  resolveConnection,
} from "../src/connection";
import { SyncEngine, type SyncIndex } from "../src/sync";

const direct: ConnectionSettings = {
  apiUrl: "https://api.hindsight.vectorize.io",
  apiKey: "",
  bankId: "",
  tailscaleUrl: "",
  tailscaleApiKey: "",
  tailscaleBankId: "",
};

describe("resolveConnection", () => {
  it("keeps the legacy direct defaults", () => {
    expect(resolveConnection(direct)).toEqual({
      url: "https://api.hindsight.vectorize.io",
      token: "",
      bankId: "obsidian",
    });
  });

  it("normalizes a Tailscale HTTPS base URL and keeps its credentials separate", () => {
    expect(
      resolveConnection({
        ...direct,
        connectionMode: "tailscale",
        apiKey: "direct-secret",
        bankId: "direct-bank",
        tailscaleUrl: "  https://host.example.ts.net/hindsight/  ",
        tailscaleApiKey: " private-key ",
        tailscaleBankId: " coding-agent::workspace ",
      })
    ).toEqual({
      url: "https://host.example.ts.net/hindsight",
      token: "private-key",
      bankId: "coding-agent::workspace",
    });
  });

  it.each([
    ["http://host.example.ts.net"],
    ["https://user:pass@host.example.ts.net"],
    ["https://host.example.ts.net/path?x=1"],
    ["https://host.example.ts.net/path#fragment"],
    ["https://host.example.ts.net/?"],
    ["   "],
    ["not a url"],
  ])("rejects an insecure or malformed Tailscale URL: %s", (tailscaleUrl) => {
    expect(
      resolveConnection({
        ...direct,
        connectionMode: "tailscale",
        tailscaleUrl,
        tailscaleBankId: "obsidian",
      })
    ).toBeNull();
  });

  it("requires an explicit Tailscale bank and never falls back to the cloud", () => {
    expect(
      resolveConnection({
        ...direct,
        connectionMode: "tailscale",
        tailscaleUrl: "https://host.example.ts.net",
        tailscaleBankId: "   ",
      })
    ).toBeNull();
  });

  it("rejects an empty direct URL", () => {
    expect(resolveConnection({ ...direct, apiUrl: "   " })).toBeNull();
  });
});

describe("connectionKey", () => {
  it("ignores credentials and trailing slashes but changes with destination", () => {
    const a = connectionKey({ url: "https://h.example/x/", token: "a", bankId: "bank" });
    expect(connectionKey({ url: "https://h.example/x", token: "z", bankId: "bank" })).toBe(a);
    expect(connectionKey({ url: "https://h.example/x", token: "a", bankId: "other" })).not.toBe(a);
    expect(connectionKey({ url: "https://other.example/x", token: "a", bankId: "bank" })).not.toBe(a);
  });
});

describe("bindIndexOnLoad", () => {
  const source: SyncIndex = { "gone.md": { hash: "h", mtime: 1, syncedAt: "T" } };
  const a = { url: "https://a.example", token: "", bankId: "bank-a" };
  const b = { url: "https://b.example", token: "", bankId: "bank-b" };

  it("adopts a legacy direct index once", () => {
    const result = bindIndexOnLoad(
      { connectionKey: null, syncIndex: source, lastSyncAt: 5 },
      a,
      true
    );
    expect(result.connectionKey).toBe(connectionKey(a));
    expect(result.syncIndex).toBe(source);
    expect(result.lastSyncAt).toBe(5);
    expect(result.changed).toBe(true);
  });

  it("does not adopt legacy state for a Tailscale connection", () => {
    const result = bindIndexOnLoad(
      { connectionKey: null, syncIndex: source, lastSyncAt: 5 },
      b,
      false
    );
    expect(result.connectionKey).toBe(connectionKey(b));
    expect(result.syncIndex).toEqual({});
    expect(result.lastSyncAt).toBeNull();
  });

  it("never reuses a destination A index against destination B", async () => {
    const result = bindIndexOnLoad(
      { connectionKey: connectionKey(a), syncIndex: source, lastSyncAt: 5 },
      b,
      false
    );
    expect(result.syncIndex).toEqual({});
    expect(result.lastSyncAt).toBeNull();

    const client = {
      retain: vi.fn(async () => {}),
      deleteDocument: vi.fn(async () => {}),
    };
    const engine = new SyncEngine(
      client as unknown as HindsightClient,
      { getMarkdownFiles: () => [], read: async () => "" },
      {
        bankId: "bank-b",
        includeFolders: [],
        excludeFolders: [],
        vaultName: "Vault",
        prefixDocId: true,
      },
      result.syncIndex,
      async () => {}
    );
    await engine.reconcile();
    expect(client.deleteDocument).not.toHaveBeenCalled();
  });

  it("keeps an index and its owner when a profile is temporarily incomplete", () => {
    const stored = { connectionKey: connectionKey(a), syncIndex: source, lastSyncAt: 5 };
    const result = bindIndexOnLoad(stored, null, false);
    expect(result.connectionKey).toBe(connectionKey(a));
    expect(result.syncIndex).toBe(source);
    expect(result.lastSyncAt).toBe(5);
    expect(result.changed).toBe(false);
  });

  it("keeps an index when only the credential changes", () => {
    const result = bindIndexOnLoad(
      { connectionKey: connectionKey(a), syncIndex: source, lastSyncAt: 5 },
      { ...a, token: "fresh-secret" },
      false
    );
    expect(result.connectionKey).toBe(connectionKey(a));
    expect(result.syncIndex).toBe(source);
    expect(result.changed).toBe(false);
  });
});
