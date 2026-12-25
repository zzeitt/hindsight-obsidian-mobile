import type { SyncIndex } from "./sync";

export type ConnectionMode = "direct" | "tailscale";

export interface ConnectionSettings {
  connectionMode?: ConnectionMode;
  apiUrl: string;
  apiKey: string;
  bankId: string;
  tailscaleUrl: string;
  tailscaleApiKey: string;
  tailscaleBankId: string;
}

export interface Connection {
  url: string;
  token: string;
  bankId: string;
}

export interface StoredIndex {
  connectionKey: string | null;
  syncIndex: SyncIndex;
  lastSyncAt: number | null;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function resolveTailscale(settings: ConnectionSettings): Connection | null {
  const raw = settings.tailscaleUrl.trim();
  if (!raw || raw.includes("?") || raw.includes("#")) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) return null;
  if (parsed.username || parsed.password) return null;
  const bankId = settings.tailscaleBankId.trim();
  if (!bankId) return null;
  return {
    url: parsed.toString().replace(/\/+$/, ""),
    token: settings.tailscaleApiKey.trim(),
    bankId,
  };
}

function resolveDirect(settings: ConnectionSettings): Connection | null {
  const url = normalizeUrl(settings.apiUrl);
  if (!url) return null;
  return {
    url,
    token: settings.apiKey.trim(),
    bankId: settings.bankId.trim() || "obsidian",
  };
}

export function resolveConnection(settings: ConnectionSettings): Connection | null {
  return settings.connectionMode === "tailscale"
    ? resolveTailscale(settings)
    : resolveDirect(settings);
}

export function connectionKey(connection: Connection): string {
  return JSON.stringify([normalizeUrl(connection.url), connection.bankId]);
}

export function bindIndexOnLoad(
  stored: StoredIndex,
  connection: Connection | null,
  legacyDirect: boolean
): StoredIndex & { changed: boolean } {
  if (!connection) return { ...stored, changed: false };
  const key = connectionKey(connection);
  if (stored.connectionKey === key) return { ...stored, changed: false };
  if (!stored.connectionKey && legacyDirect) {
    return { ...stored, connectionKey: key, changed: true };
  }
  return { connectionKey: key, syncIndex: {}, lastSyncAt: null, changed: true };
}
